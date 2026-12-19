import {
  AccountNode,
  AnalysisSnapshot,
  BankId,
  DetectedCluster,
  EvaluationMetrics,
  NodeGraphMetrics,
  NodeRiskResult,
  ReasonCode,
  RiskLevel,
  TransactionEdge,
} from './types';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getRiskLevel(score: number): RiskLevel {
  if (score >= 80) return 'CRITICAL';
  if (score >= 60) return 'HIGH';
  if (score >= 30) return 'MEDIUM';
  return 'LOW';
}

/**
 * Detects all nodes participating in directed cycles of length 3..5 using bounded DFS.
 */
function detectCycleNodes(
  nodeIds: string[],
  outEdgesMap: Map<string, TransactionEdge[]>
): Set<string> {
  const inCycle = new Set<string>();
  const adj = new Map<string, Set<string>>();

  for (const id of nodeIds) {
    const targets = new Set<string>();
    for (const e of outEdgesMap.get(id) ?? []) {
      if (e.source !== e.target) {
        targets.add(e.target);
      }
    }
    adj.set(id, targets);
  }

  for (const startId of nodeIds) {
    const path: string[] = [startId];
    const visitedInPath = new Set<string>([startId]);

    const dfs = (current: string) => {
      const neighbors = adj.get(current);
      if (!neighbors) return;

      for (const next of neighbors) {
        if (next === startId && path.length >= 3 && path.length <= 5) {
          for (const member of path) {
            inCycle.add(member);
          }
          continue;
        }
        if (!visitedInPath.has(next) && path.length < 5) {
          visitedInPath.add(next);
          path.push(next);
          dfs(next);
          path.pop();
          visitedInPath.delete(next);
        }
      }
    };

    dfs(startId);
  }

  return inCycle;
}

/**
 * Computes minimum hold time deltas between incoming and subsequent outgoing edges.
 */
function computeHoldTimeStats(
  inEdges: TransactionEdge[],
  outEdges: TransactionEdge[]
): { avgHoldTimeMins: number; pairCount: number } {
  if (inEdges.length === 0 || outEdges.length === 0) {
    return { avgHoldTimeMins: 999, pairCount: 0 };
  }

  const sortedOut = [...outEdges].sort(
    (a, b) => a.minutesFromStart - b.minutesFromStart
  );

  const deltas: number[] = [];
  for (const inTx of inEdges) {
    const nextOut = sortedOut.find(
      (outTx) => outTx.minutesFromStart >= inTx.minutesFromStart
    );
    if (nextOut) {
      deltas.push(nextOut.minutesFromStart - inTx.minutesFromStart);
    }
  }

  if (deltas.length === 0) {
    return { avgHoldTimeMins: 999, pairCount: 0 };
  }

  const sum = deltas.reduce((acc, d) => acc + d, 0);
  return {
    avgHoldTimeMins: Math.round((sum / deltas.length) * 10) / 10,
    pairCount: deltas.length,
  };
}

/**
 * Checks whether incoming transactions exhibit structured smurfing fan-in:
 * inDegree >= 4 with low-variance amounts within a tight time window.
 */
function isSmurfingFanIn(inEdges: TransactionEdge[]): boolean {
  if (inEdges.length < 4) return false;
  const instantIn = inEdges.filter((e) => e.channel === 'INSTANT_TRANSFER');
  if (instantIn.length < 4) return false;

  const amounts = instantIn.map((e) => e.amount);
  const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
  if (mean < 200) return false;

  const variance =
    amounts.reduce((acc, a) => acc + Math.pow(a - mean, 2), 0) / amounts.length;
  const stdDev = Math.sqrt(variance);
  const cv = stdDev / mean;

  const times = instantIn.map((e) => e.minutesFromStart);
  const windowMins = Math.max(...times) - Math.min(...times);

  return cv < 0.25 && windowMins <= 35;
}

function computeEvaluationMetrics(
  nodes: AccountNode[],
  predictedFlags: Map<string, boolean>
): EvaluationMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const node of nodes) {
    const predicted = predictedFlags.get(node.id) ?? false;
    const actual = node.isGroundTruthMule;
    if (predicted && actual) tp++;
    else if (predicted && !actual) fp++;
    else if (!predicted && !actual) tn++;
    else fn++;
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1Score =
    precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;
  const falsePositiveRate = fp + tn > 0 ? fp / (fp + tn) : 0;

  return {
    tp,
    fp,
    tn,
    fn,
    precision: Math.round(precision * 1000) / 1000,
    recall: Math.round(recall * 1000) / 1000,
    f1Score: Math.round(f1Score * 1000) / 1000,
    falsePositiveRate: Math.round(falsePositiveRate * 1000) / 1000,
  };
}

function inferClusterMeta(
  componentNodes: AccountNode[],
  riskResults: Record<string, NodeRiskResult>
): { name: string; patternType: string; summary: string } {
  const hasCycle = componentNodes.some((n) => riskResults[n.id]?.metrics.inCycle);
  const hasSmurfHub = componentNodes.some((n) =>
    riskResults[n.id]?.reasonCodes.some((r) => r.code === 'SMURFING_FAN_IN')
  );

  if (hasCycle) {
    return {
      name: 'Circular Round-Trip Wash Cycle',
      patternType: 'Circular Cycle',
      summary: `${componentNodes.length} cross-bank accounts forming a closed-loop rapid fund cycle to obscure origin.`,
    };
  }
  if (hasSmurfHub) {
    return {
      name: 'Cross-Bank Smurfing Ring',
      patternType: 'Smurfing Fan-In / Fan-Out',
      summary: `${componentNodes.length} accounts coordinating structured sub-threshold deposits into a central aggregator with rapid cash-out.`,
    };
  }
  return {
    name: 'Rapid Cross-Bank Layering Chain',
    patternType: 'Rapid Layering Chain',
    summary: `${componentNodes.length} accounts relaying high-value transfers across multiple banks with minimal hold times.`,
  };
}

/**
 * Runs graph feature extraction, explainable mule scoring, naive baseline comparison,
 * connected-component clustering, and precision/recall evaluation.
 */
export function analyzeTransactionNetwork(
  nodes: AccountNode[],
  edges: TransactionEdge[],
  riskThreshold = 60
): AnalysisSnapshot {
  const nodeMap = new Map<string, AccountNode>(nodes.map((n) => [n.id, n]));
  const inEdgesMap = new Map<string, TransactionEdge[]>();
  const outEdgesMap = new Map<string, TransactionEdge[]>();

  for (const node of nodes) {
    inEdgesMap.set(node.id, []);
    outEdgesMap.set(node.id, []);
  }

  for (const edge of edges) {
    inEdgesMap.get(edge.target)?.push(edge);
    outEdgesMap.get(edge.source)?.push(edge);
  }

  const cycleNodeSet = detectCycleNodes(
    nodes.map((n) => n.id),
    outEdgesMap
  );

  // Pass 1: Extract graph metrics and primary node signals
  const metricsMap = new Map<string, NodeGraphMetrics>();
  const reasonMap = new Map<string, ReasonCode[]>();
  const smurfHubIds = new Set<string>();
  const rapidRelayIds = new Set<string>();

  for (const node of nodes) {
    const inEdges = inEdgesMap.get(node.id) ?? [];
    const outEdges = outEdgesMap.get(node.id) ?? [];

    const inDegree = inEdges.length;
    const outDegree = outEdges.length;
    const totalInflow =
      Math.round(inEdges.reduce((s, e) => s + e.amount, 0) * 100) / 100;
    const totalOutflow =
      Math.round(outEdges.reduce((s, e) => s + e.amount, 0) * 100) / 100;

    const passThroughRatio =
      totalInflow > 0 && totalOutflow > 0
        ? Math.round(
            (Math.min(totalInflow, totalOutflow) /
              Math.max(totalInflow, totalOutflow, 1)) *
              1000
          ) / 1000
        : 0;

    const { avgHoldTimeMins, pairCount } = computeHoldTimeStats(
      inEdges,
      outEdges
    );

    const bankSet = new Set<BankId>([node.bank]);
    for (const e of inEdges) {
      const src = nodeMap.get(e.source);
      if (src) bankSet.add(src.bank);
    }
    for (const e of outEdges) {
      const dst = nodeMap.get(e.target);
      if (dst) bankSet.add(dst.bank);
    }
    const crossBankCount = bankSet.size;
    const inCycle = cycleNodeSet.has(node.id);

    metricsMap.set(node.id, {
      inDegree,
      outDegree,
      totalInflow,
      totalOutflow,
      passThroughRatio,
      avgHoldTimeMins,
      crossBankCount,
      inCycle,
    });

    const reasons: ReasonCode[] = [];

    // --- Risk Signals ---
    const isRapidPassThrough =
      pairCount > 0 &&
      totalInflow >= 500 &&
      passThroughRatio > 0.85 &&
      avgHoldTimeMins < 30;
    if (isRapidPassThrough) {
      reasons.push({
        code: 'RAPID_PASS_THROUGH',
        label: 'Rapid Pass-Through Velocity',
        impact: 38,
        type: 'risk',
        explanation: `${Math.round(passThroughRatio * 100)}% of inflow forwarded with ${avgHoldTimeMins}m average hold time.`,
      });
    }

    if (
      crossBankCount >= 3 &&
      pairCount > 0 &&
      totalInflow >= 1000 &&
      avgHoldTimeMins < 30
    ) {
      reasons.push({
        code: 'CROSS_BANK_LAYERING',
        label: 'Cross-Bank Layering Hop',
        impact: 28,
        type: 'risk',
        explanation: `Funds transit across ${crossBankCount} distinct banks with fast relay hops.`,
      });
      if (isRapidPassThrough) {
        rapidRelayIds.add(node.id);
      }
    }

    if (isSmurfingFanIn(inEdges)) {
      smurfHubIds.add(node.id);
      reasons.push({
        code: 'SMURFING_FAN_IN',
        label: 'Structured Smurfing Fan-In',
        impact: 40,
        type: 'risk',
        explanation: `${inDegree} structured low-variance instant deposits received in a tight burst window.`,
      });
    }

    if (inCycle) {
      reasons.push({
        code: 'CIRCULAR_FLOW_CYCLE',
        label: 'Circular Round-Trip Cycle',
        impact: 45,
        type: 'risk',
        explanation: 'Account participates in a closed directed transfer cycle (3-5 hops).',
      });
    }

    const totalVolume = totalInflow + totalOutflow;
    if (node.accountAgeDays < 45 && totalVolume >= 800) {
      reasons.push({
        code: 'NEW_ACCOUNT_SPIKE',
        label: 'New Account Volume Spike',
        impact: 24,
        type: 'risk',
        explanation: `Account is only ${node.accountAgeDays} days old with $${totalVolume.toLocaleString()} total flow.`,
      });
    }

    // --- Benign Hub Dampeners ---
    const merchantInCount = inEdges.filter(
      (e) => e.channel === 'MERCHANT_PAY'
    ).length;
    const hasBatchOut = outEdges.some((e) => e.channel === 'BATCH_SETTLEMENT');
    if (
      node.accountAgeDays > 180 &&
      merchantInCount >= 5 &&
      (hasBatchOut || outDegree <= 2)
    ) {
      reasons.push({
        code: 'MERCHANT_SETTLEMENT_PROFILE',
        label: 'Verified Merchant Settlement',
        impact: -35,
        type: 'dampener',
        explanation: `Established account (${node.accountAgeDays}d) receiving ${merchantInCount} retail merchant payments before batch settlement.`,
      });
    }

    const hasBatchIn = inEdges.some((e) => e.channel === 'BATCH_SETTLEMENT');
    const batchOutCount = outEdges.filter(
      (e) => e.channel === 'BATCH_SETTLEMENT'
    ).length;
    if (
      node.accountAgeDays > 180 &&
      inDegree === 1 &&
      hasBatchIn &&
      batchOutCount >= 5
    ) {
      reasons.push({
        code: 'PAYROLL_DISTRIBUTION_CADENCE',
        label: 'Corporate Payroll Cadence',
        impact: -35,
        type: 'dampener',
        explanation: `Established account (${node.accountAgeDays}d) distributing ${batchOutCount} scheduled batch salary payouts from single treasury funding.`,
      });
    }

    if (pairCount > 0 && avgHoldTimeMins > 120) {
      reasons.push({
        code: 'HIGH_HOLD_RETENTION',
        label: 'High Fund Hold Retention',
        impact: -25,
        type: 'dampener',
        explanation: `Average hold time of ${avgHoldTimeMins}m (>2 hours) indicates normal settlement retention rather than mule pass-through.`,
      });
    }

    reasonMap.set(node.id, reasons);
  }

  // Pass 2: 1-hop structural motif association for smurfing & layering endpoints
  for (const node of nodes) {
    if (node.accountAgeDays >= 45) continue;
    const reasons = reasonMap.get(node.id) ?? [];
    const inEdges = inEdgesMap.get(node.id) ?? [];
    const outEdges = outEdgesMap.get(node.id) ?? [];

    const linkedToSmurfHub =
      outEdges.some(
        (e) =>
          e.channel === 'INSTANT_TRANSFER' &&
          e.amount >= 500 &&
          smurfHubIds.has(e.target)
      ) ||
      inEdges.some(
        (e) =>
          e.channel === 'INSTANT_TRANSFER' &&
          e.amount >= 500 &&
          smurfHubIds.has(e.source)
      );

    if (linkedToSmurfHub && !smurfHubIds.has(node.id)) {
      reasons.push({
        code: 'SMURFING_MOTIF_LINK',
        label: 'Smurfing Ring Participant',
        impact: 42,
        type: 'risk',
        explanation: 'Young account transacting instant structured funds directly with a detected smurfing aggregator.',
      });
    }

    const linkedToRapidRelay =
      outEdges.some(
        (e) =>
          e.channel === 'INSTANT_TRANSFER' &&
          e.amount >= 2000 &&
          rapidRelayIds.has(e.target)
      ) ||
      inEdges.some(
        (e) =>
          e.channel === 'INSTANT_TRANSFER' &&
          e.amount >= 2000 &&
          rapidRelayIds.has(e.source)
      );

    if (
      linkedToRapidRelay &&
      !rapidRelayIds.has(node.id) &&
      !reasons.some((r) => r.code === 'RAPID_PASS_THROUGH')
    ) {
      reasons.push({
        code: 'LAYERING_CHAIN_LINK',
        label: 'Layering Chain Endpoint',
        impact: 40,
        type: 'risk',
        explanation: 'Young account originating or terminating high-value instant flow into a cross-bank layering relay.',
      });
    }
  }

  // Finalize NodeRiskResult and Naive Baseline flags
  const riskResults: Record<string, NodeRiskResult> = {};
  const vigilFlags = new Map<string, boolean>();
  const naiveFlags = new Map<string, boolean>();

  for (const node of nodes) {
    const metrics = metricsMap.get(node.id)!;
    const reasonCodes = reasonMap.get(node.id) ?? [];
    const rawScore = reasonCodes.reduce((acc, r) => acc + r.impact, 0);
    const riskScore = clamp(Math.round(rawScore), 0, 100);
    const riskLevel = getRiskLevel(riskScore);
    const isFlagged = riskScore >= riskThreshold;

    const totalVolume = metrics.totalInflow + metrics.totalOutflow;
    const naiveVolumeFlagged =
      totalVolume > 6000 || metrics.inDegree >= 5 || metrics.outDegree >= 5;

    riskResults[node.id] = {
      accountId: node.id,
      riskScore,
      riskLevel,
      isFlagged,
      naiveVolumeFlagged,
      reasonCodes,
      metrics,
    };

    vigilFlags.set(node.id, isFlagged);
    naiveFlags.set(node.id, naiveVolumeFlagged);
  }

  // Connected-components clustering on flagged nodes
  const flaggedIds = new Set(
    nodes.filter((n) => riskResults[n.id].isFlagged).map((n) => n.id)
  );

  const undirectedFlaggedAdj = new Map<string, Set<string>>();
  for (const id of flaggedIds) {
    undirectedFlaggedAdj.set(id, new Set<string>());
  }
  for (const edge of edges) {
    if (flaggedIds.has(edge.source) && flaggedIds.has(edge.target)) {
      undirectedFlaggedAdj.get(edge.source)!.add(edge.target);
      undirectedFlaggedAdj.get(edge.target)!.add(edge.source);
    }
  }

  const visited = new Set<string>();
  const clusters: DetectedCluster[] = [];
  let clusterIdx = 1;

  for (const id of flaggedIds) {
    if (visited.has(id)) continue;
    const componentIds: string[] = [];
    const queue: string[] = [id];
    visited.add(id);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      componentIds.push(curr);
      for (const neighbor of undirectedFlaggedAdj.get(curr) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    const componentNodes = componentIds
      .map((cid) => nodeMap.get(cid)!)
      .filter(Boolean);
    const componentSet = new Set(componentIds);

    const clusterEdges = edges.filter(
      (e) => componentSet.has(e.source) && componentSet.has(e.target)
    );
    const totalVolume =
      Math.round(clusterEdges.reduce((s, e) => s + e.amount, 0) * 100) / 100;
    const avgRiskScore =
      Math.round(
        (componentIds.reduce((s, cid) => s + riskResults[cid].riskScore, 0) /
          componentIds.length) *
          10
      ) / 10;

    const banksInvolved = Array.from(
      new Set(componentNodes.map((n) => n.bank))
    );
    const meta = inferClusterMeta(componentNodes, riskResults);

    clusters.push({
      id: `cluster-${clusterIdx++}`,
      name: meta.name,
      patternType: meta.patternType,
      nodeIds: componentIds,
      totalVolume,
      avgRiskScore,
      banksInvolved,
      summary: meta.summary,
    });
  }

  const vigilMetrics = computeEvaluationMetrics(nodes, vigilFlags);
  const naiveBaselineMetrics = computeEvaluationMetrics(nodes, naiveFlags);

  return {
    nodes,
    edges,
    riskResults,
    clusters,
    vigilMetrics,
    naiveBaselineMetrics,
  };
}

export interface ThresholdCurvePoint {
  threshold: number;
  precision: number;
  recall: number;
  f1Score: number;
  falsePositiveRate: number;
}

const CALIBRATION_THRESHOLDS = [25, 35, 45, 55, 60, 70, 80, 90];

/**
 * Evaluates VigilGraph precision, recall, F1, and false positive rate across
 * calibration thresholds [25..90] for the live threshold calibration curve.
 */
export function computeThresholdCurve(
  nodes: AccountNode[],
  edges: TransactionEdge[]
): ThresholdCurvePoint[] {
  // Compute scores once at default threshold, then sweep threshold cleanly
  const baseSnapshot = analyzeTransactionNetwork(nodes, edges, 60);
  const scoreEntries = nodes.map((node) => ({
    node,
    score: baseSnapshot.riskResults[node.id]?.riskScore ?? 0,
  }));

  return CALIBRATION_THRESHOLDS.map((threshold) => {
    const flags = new Map<string, boolean>();
    for (const entry of scoreEntries) {
      flags.set(entry.node.id, entry.score >= threshold);
    }
    const m = computeEvaluationMetrics(nodes, flags);
    return {
      threshold,
      precision: m.precision,
      recall: m.recall,
      f1Score: m.f1Score,
      falsePositiveRate: m.falsePositiveRate,
    };
  });
}
