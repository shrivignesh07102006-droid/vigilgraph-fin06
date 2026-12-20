import {
  AccountNode,
  AnalysisSnapshot,
  NodeRiskResult,
  TransactionEdge,
} from './types';

export interface AccountExplanation {
  summary: string;
  observedEvidence: string[];
  inferredRisk: string[];
}

/**
 * Generates an understandable, data-backed AI explanation for an account
 * separating observed transaction/device evidence from inferred graph risk.
 */
export function buildAccountExplanation(
  account: AccountNode,
  risk: NodeRiskResult
): AccountExplanation {
  const observedEvidence: string[] = [];
  const inferredRisk: string[] = [];

  const { metrics } = risk;
  observedEvidence.push(
    `Observed ${metrics.inDegree} incoming ($${metrics.totalInflow.toLocaleString()}) and ${metrics.outDegree} outgoing ($${metrics.totalOutflow.toLocaleString()}) transactions.`
  );

  if (metrics.inDegree > 0 && metrics.outDegree > 0) {
    observedEvidence.push(
      `Pass-through ratio is ${Math.round(metrics.passThroughRatio * 100)}% with ${
        metrics.avgHoldTimeMins >= 999
          ? 'no rapid follow-on relay'
          : `${metrics.avgHoldTimeMins}m average hold time`
      }.`
    );
  }

  if (metrics.crossBankCount >= 2) {
    observedEvidence.push(
      `Transacts across ${metrics.crossBankCount} distinct financial institutions.`
    );
  }

  if (account.deviceHash && risk.sharedDevicePeers > 0) {
    observedEvidence.push(
      `Shares device fingerprint ${account.deviceHash}${
        account.ipSubnet ? ` (${account.ipSubnet})` : ''
      } with ${risk.sharedDevicePeers} other account(s).`
    );
  }

  if (metrics.inCycle) {
    inferredRisk.push(
      'Participates in a closed directed transfer cycle (3–5 hops), characteristic of round-trip layering.'
    );
  }
  if (risk.neighborContagionScore > 0) {
    inferredRisk.push(
      `2-hop neighborhood message passing added +${risk.neighborContagionScore} risk from adjacent mule or shared-device peers.`
    );
  }
  if (risk.betweennessCentrality > 0) {
    inferredRisk.push(
      `Graph betweenness centrality is ${risk.betweennessCentrality}, indicating structural bridge/relay positioning.`
    );
  }
  if (risk.dampenerOffset > 0) {
    inferredRisk.push(
      `Benign hub dampeners reduced risk by -${risk.dampenerOffset} based on account maturity (${account.accountAgeDays}d) and settlement cadence.`
    );
  }

  // Plain-English summary built strictly from triggered signals
  const codes = new Set(risk.reasonCodes.map((r) => r.code));
  const parts: string[] = [];

  if (risk.isFlagged) {
    if (codes.has('CIRCULAR_FLOW_CYCLE')) {
      parts.push(
        'This account was flagged because it participates in a rapid closed-loop circular transfer cycle across multiple banks.'
      );
    } else if (codes.has('SMURFING_FAN_IN')) {
      parts.push(
        'This account was flagged as a smurfing aggregator receiving structured low-variance deposits and rapidly forwarding funds.'
      );
    } else if (
      codes.has('RAPID_PASS_THROUGH') ||
      codes.has('CROSS_BANK_LAYERING')
    ) {
      parts.push(
        'This account was flagged because it rapidly received and forwarded funds across multiple banks with minimal hold time.'
      );
    } else {
      parts.push(
        'This account was flagged due to elevated structural and neighborhood risk signals.'
      );
    }

    if (codes.has('SHARED_DEVICE_ENTITY')) {
      parts.push(
        `It also shares device fingerprint ${account.deviceHash ?? ''} with other suspicious cross-bank accounts.`
      );
    }
  } else if (
    codes.has('MERCHANT_SETTLEMENT_PROFILE') ||
    codes.has('PAYROLL_DISTRIBUTION_CADENCE')
  ) {
    parts.push(
      `This account is protected as a legitimate high-volume hub (${account.accountAgeDays}d old) whose settlement cadence and hold retention outweigh raw volume.`
    );
  } else {
    parts.push(
      'This account exhibits normal transaction velocity and does not exceed the active risk threshold.'
    );
  }

  return {
    summary: parts.join(' '),
    observedEvidence,
    inferredRisk,
  };
}

export interface StoryStep {
  stepNumber: number;
  title: string;
  description: string;
  highlightNodeIds: string[];
  highlightEdgeIds: string[];
  focusAccountId: string | null;
  directionLabel: string;
}

export interface PatternStory {
  id: 'smurfing_ring' | 'rapid_layering' | 'circular_cycle';
  name: string;
  steps: StoryStep[];
}

/**
 * Builds 6-step Money-Flow Story Mode walkthroughs for the 3 planted patterns
 * using actual nodes, edges, and risk results from the active snapshot.
 */
export function buildPatternStories(snapshot: AnalysisSnapshot): PatternStory[] {
  const nodeMap = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const stories: PatternStory[] = [];

  const specs: Array<{
    id: PatternStory['id'];
    name: string;
  }> = [
    { id: 'smurfing_ring', name: 'Smurfing Fan-In / Fan-Out' },
    { id: 'rapid_layering', name: 'Rapid Cross-Bank Layering' },
    { id: 'circular_cycle', name: 'Circular Round-Trip Cycle' },
  ];

  for (const spec of specs) {
    const patternNodes = snapshot.nodes.filter(
      (n) => n.groundTruthPattern === spec.id
    );
    if (patternNodes.length === 0) continue;

    const patternIdSet = new Set(patternNodes.map((n) => n.id));
    const patternEdges: TransactionEdge[] = snapshot.edges
      .filter((e) => patternIdSet.has(e.source) && patternIdSet.has(e.target))
      .sort((a, b) => a.minutesFromStart - b.minutesFromStart);

    if (patternEdges.length === 0) continue;

    const entryEdge = patternEdges[0];
    const midEdges =
      patternEdges.length > 2
        ? patternEdges.slice(1, patternEdges.length - 1)
        : patternEdges;
    const exitEdge = patternEdges[patternEdges.length - 1];

    const banks = Array.from(new Set(patternNodes.map((n) => n.bank)));
    const topRiskNode = [...patternNodes].sort(
      (a, b) =>
        (snapshot.riskResults[b.id]?.riskScore ?? 0) -
        (snapshot.riskResults[a.id]?.riskScore ?? 0)
    )[0];
    const topRisk = topRiskNode ? snapshot.riskResults[topRiskNode.id] : undefined;
    const totalVol = patternEdges.reduce((s, e) => s + e.amount, 0);

    const entrySrc = nodeMap.get(entryEdge.source);
    const entryDst = nodeMap.get(entryEdge.target);
    const exitSrc = nodeMap.get(exitEdge.source);
    const exitDst = nodeMap.get(exitEdge.target);

    const topSignals = (topRisk?.reasonCodes ?? [])
      .filter((r) => r.type === 'risk')
      .map((r) => `${r.code} (+${r.impact})`)
      .join(', ');

    const steps: StoryStep[] = [
      {
        stepNumber: 1,
        title: 'Money Enters the Suspicious Network',
        description: `At T+${entryEdge.minutesFromStart}m, ${entrySrc?.label ?? entryEdge.source} (${entrySrc?.bank ?? ''}) initiates $${entryEdge.amount.toLocaleString()} via ${entryEdge.channel} into ${entryDst?.label ?? entryEdge.target}.`,
        highlightNodeIds: [entryEdge.source, entryEdge.target],
        highlightEdgeIds: [entryEdge.id],
        focusAccountId: entryEdge.source,
        directionLabel: `${entrySrc?.bank ?? ''} → ${entryDst?.bank ?? ''}`,
      },
      {
        stepNumber: 2,
        title: 'Funds Move Between Connected Accounts',
        description: `${midEdges.length} rapid follow-on transfer(s) relay funds toward ${exitDst?.label ?? exitEdge.target}, totaling $${Math.round(totalVol).toLocaleString()} across ${patternEdges.length} hops.`,
        highlightNodeIds: Array.from(
          new Set(midEdges.flatMap((e) => [e.source, e.target]))
        ),
        highlightEdgeIds: midEdges.map((e) => e.id),
        focusAccountId: exitEdge.source,
        directionLabel: `${exitSrc?.label ?? exitEdge.source} → ${exitDst?.label ?? exitEdge.target}`,
      },
      {
        stepNumber: 3,
        title: 'Multiple Banks Become Involved',
        description: `Transfers span ${banks.length} institutions (${banks.join(', ')}), creating cross-bank blind spots for isolated single-bank monitoring.`,
        highlightNodeIds: patternNodes.map((n) => n.id),
        highlightEdgeIds: patternEdges.map((e) => e.id),
        focusAccountId: topRiskNode?.id ?? null,
        directionLabel: `${banks.length} Banks Crossed`,
      },
      {
        stepNumber: 4,
        title: 'Detection Engine Identifies Suspicious Behavior',
        description: `${topRiskNode?.label ?? 'Hub'} exhibits ${Math.round((topRisk?.metrics.passThroughRatio ?? 0) * 100)}% pass-through velocity and ${
          (topRisk?.metrics.avgHoldTimeMins ?? 999) >= 999
            ? 'tight burst timing'
            : `${topRisk?.metrics.avgHoldTimeMins}m avg hold time`
        }, scoring ${topRisk?.riskScore ?? 0}/100.`,
        highlightNodeIds: patternNodes.map((n) => n.id),
        highlightEdgeIds: patternEdges.map((e) => e.id),
        focusAccountId: topRiskNode?.id ?? null,
        directionLabel: `Risk Score: ${topRisk?.riskScore ?? 0}/100`,
      },
      {
        stepNumber: 5,
        title: 'AI Explains the Risk',
        description: topSignals
          ? `Triggered signals on ${topRiskNode?.label}: ${topSignals}.`
          : `2-hop graph propagation and behavioral telemetry confirm coordinated mule activity.`,
        highlightNodeIds: patternNodes.map((n) => n.id),
        highlightEdgeIds: patternEdges.map((e) => e.id),
        focusAccountId: topRiskNode?.id ?? null,
        directionLabel: 'Explainable Reason Codes',
      },
      {
        stepNumber: 6,
        title: 'Investigation Result Displayed',
        description: `All ${patternNodes.length} accounts in this ${spec.name} ring are isolated into an actionable cluster ready for pre-settlement blocking or SAR export.`,
        highlightNodeIds: patternNodes.map((n) => n.id),
        highlightEdgeIds: patternEdges.map((e) => e.id),
        focusAccountId: topRiskNode?.id ?? null,
        directionLabel: `${patternNodes.length} Accounts Isolated`,
      },
    ];

    stories.push({
      id: spec.id,
      name: spec.name,
      steps,
    });
  }

  return stories;
}
