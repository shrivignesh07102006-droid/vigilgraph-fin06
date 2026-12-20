import dagre from 'dagre';
import { Edge, MarkerType, Node } from '@xyflow/react';
import {
  AccountNode,
  AnalysisSnapshot,
  BankId,
  DetectedCluster,
  NodeRiskResult,
} from './types';

export type ViewMode = 'vigil' | 'naive';
export type VisibilityFilter = 'all' | 'suspicious_and_hubs' | 'flagged_only';

export interface AccountNodeData extends Record<string, unknown> {
  account: AccountNode;
  risk: NodeRiskResult;
  viewMode: ViewMode;
  showGroundTruth: boolean;
  isSelected: boolean;
  isDimmed: boolean;
}

export interface BuildGraphOptions {
  snapshot: AnalysisSnapshot;
  viewMode: ViewMode;
  visibilityFilter: VisibilityFilter;
  selectedBanks: BankId[];
  selectedClusterId: string | null;
  selectedNodeId: string | null;
  showGroundTruth: boolean;
  showDeviceLinks?: boolean;
  showLegitimate?: boolean;
  showSuspicious?: boolean;
  deviceFilter?: 'all' | 'linked_only';
  storyHighlightNodeIds?: string[] | null;
  storyHighlightEdgeIds?: string[] | null;
  maxTimeMins?: number;
}

const NODE_WIDTH = 244;
const NODE_HEIGHT = 92;

function formatAmountPill(amount: number): string {
  if (amount >= 1000) {
    return `$${(amount / 1000).toFixed(1)}k`;
  }
  return `$${Math.round(amount)}`;
}

/**
 * Arranges detected clusters in a balanced 2D widescreen constellation grid
 * so fitView zooms in comfortably and every node & label is immediately readable.
 */
function computeConstellationPositions(
  visibleAccounts: AccountNode[],
  layoutEdges: { source: string; target: string }[],
  snapshot: AnalysisSnapshot
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const placed = new Set<string>();
  const visibleMap = new Map(visibleAccounts.map((a) => [a.id, a]));

  // Arrange clusters in 2 columns for widescreen aspect ratio
  let colIndex = 0;
  let rowY = 0;
  let maxRowHeight = 0;
  const COL_WIDTH = 860;

  for (const cluster of snapshot.clusters) {
    const clusterAccounts = cluster.nodeIds
      .map((id) => visibleMap.get(id))
      .filter((a): a is AccountNode => a !== undefined && !placed.has(a.id));

    if (clusterAccounts.length === 0) continue;

    const originX = colIndex * COL_WIDTH;
    const originY = rowY;
    let blockHeight = 260;

    if (cluster.patternType === 'Circular Cycle') {
      const n = clusterAccounts.length;
      const radius = Math.max(155, n * 42);
      const cx = originX + 260;
      const cy = originY + radius + 30;
      clusterAccounts.forEach((acc, idx) => {
        const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
        positions.set(acc.id, {
          x: cx + Math.cos(angle) * radius - NODE_WIDTH / 2,
          y: cy + Math.sin(angle) * radius - NODE_HEIGHT / 2,
        });
        placed.add(acc.id);
      });
      blockHeight = radius * 2 + 120;
    } else if (cluster.patternType === 'Smurfing Fan-In / Fan-Out') {
      const sortedByIn = [...clusterAccounts].sort(
        (a, b) =>
          (snapshot.riskResults[b.id]?.metrics.inDegree ?? 0) -
          (snapshot.riskResults[a.id]?.metrics.inDegree ?? 0)
      );
      const agg = sortedByIn[0];
      const aggId = agg?.id;
      const senders = clusterAccounts.filter((a) =>
        layoutEdges.some((e) => e.source === a.id && e.target === aggId)
      );
      const receivers = clusterAccounts.filter(
        (a) => a.id !== aggId && !senders.some((s) => s.id === a.id)
      );

      const maxCol = Math.max(senders.length, receivers.length, 1);
      const colSpan = maxCol * 104;
      const centerY = originY + colSpan / 2;

      senders.forEach((acc, idx) => {
        const startY = centerY - ((senders.length - 1) * 116) / 2;
        positions.set(acc.id, { x: originX + 20, y: startY + idx * 116 });
        placed.add(acc.id);
      });

      if (agg) {
        positions.set(agg.id, { x: originX + 360, y: centerY });
        placed.add(agg.id);
      }

      receivers.forEach((acc, idx) => {
        const startY = centerY - ((receivers.length - 1) * 140) / 2;
        positions.set(acc.id, { x: originX + 690, y: startY + idx * 140 });
        placed.add(acc.id);
      });

      blockHeight = Math.max(colSpan, 240);
    } else {
      // Rapid Layering Chain -> crisp horizontal flow
      const clusterSet = new Set(clusterAccounts.map((a) => a.id));
      const inDeg = new Map<string, number>();
      const adj = new Map<string, string[]>();
      clusterAccounts.forEach((a) => {
        inDeg.set(a.id, 0);
        adj.set(a.id, []);
      });
      for (const e of layoutEdges) {
        if (clusterSet.has(e.source) && clusterSet.has(e.target)) {
          adj.get(e.source)!.push(e.target);
          inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
        }
      }
      const ordered: AccountNode[] = [];
      const q = clusterAccounts.filter((a) => (inDeg.get(a.id) ?? 0) === 0);
      const seen = new Set<string>(q.map((a) => a.id));
      while (q.length > 0) {
        const curr = q.shift()!;
        ordered.push(curr);
        for (const nxt of adj.get(curr.id) ?? []) {
          if (!seen.has(nxt) && visibleMap.has(nxt)) {
            seen.add(nxt);
            q.push(visibleMap.get(nxt)!);
          }
        }
      }
      for (const a of clusterAccounts) {
        if (!seen.has(a.id)) ordered.push(a);
      }

      // Lay out horizontally with subtle vertical wave so edges & amounts are clear
      const stepX = ordered.length > 4 ? 275 : 300;
      ordered.forEach((acc, idx) => {
        positions.set(acc.id, {
          x: originX + 20 + idx * stepX,
          y: originY + 80 + (idx % 2 === 0 ? 0 : 88),
        });
        placed.add(acc.id);
      });

      blockHeight = 250;
    }

    maxRowHeight = Math.max(maxRowHeight, blockHeight);
    if (colIndex === 1) {
      colIndex = 0;
      rowY += maxRowHeight + 90;
      maxRowHeight = 0;
    } else {
      colIndex = 1;
    }
  }

  // Place remaining unplaced nodes (Legitimate Hubs & background nodes)
  const remaining = visibleAccounts.filter((a) => !placed.has(a.id));
  if (remaining.length > 0) {
    const remainingSet = new Set(remaining.map((a) => a.id));
    const originX = colIndex * COL_WIDTH;
    const originY = rowY;

    const hasInternalEdges = layoutEdges.some(
      (e) => remainingSet.has(e.source) && remainingSet.has(e.target)
    );

    if (!hasInternalEdges && remaining.length <= 6) {
      remaining.forEach((acc, idx) => {
        positions.set(acc.id, {
          x: originX + 60 + (idx % 2) * 280,
          y: originY + 60 + Math.floor(idx / 2) * 130,
        });
      });
    } else {
      const dagreGraph = new dagre.graphlib.Graph();
      dagreGraph.setDefaultEdgeLabel(() => ({}));
      dagreGraph.setGraph({
        rankdir: 'LR',
        nodesep: 65,
        ranksep: 110,
        marginx: 30,
        marginy: 30,
      });

      for (const acc of remaining) {
        dagreGraph.setNode(acc.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
      }
      for (const edge of layoutEdges) {
        if (remainingSet.has(edge.source) && remainingSet.has(edge.target)) {
          dagreGraph.setEdge(edge.source, edge.target);
        }
      }

      dagre.layout(dagreGraph);
      for (const acc of remaining) {
        const pos = dagreGraph.node(acc.id);
        positions.set(acc.id, {
          x: (pos?.x ?? 0) - NODE_WIDTH / 2 + originX,
          y: (pos?.y ?? 0) - NODE_HEIGHT / 2 + originY,
        });
      }
    }
  }

  return positions;
}

export function buildGraphElements({
  snapshot,
  viewMode,
  visibilityFilter,
  selectedBanks,
  selectedClusterId,
  selectedNodeId,
  showGroundTruth,
  showDeviceLinks = true,
  showLegitimate = true,
  showSuspicious = true,
  deviceFilter = 'all',
  storyHighlightNodeIds = null,
  storyHighlightEdgeIds = null,
  maxTimeMins,
}: BuildGraphOptions): {
  nodes: Node<AccountNodeData>[];
  edges: Edge[];
} {
  const bankSet = new Set<BankId>(selectedBanks);
  const { nodes: allNodes, edges: allEdges, riskResults, clusters } = snapshot;

  const isFlaggedInMode = (nodeId: string): boolean => {
    const r = riskResults[nodeId];
    if (!r) return false;
    return viewMode === 'vigil' ? r.isFlagged : r.naiveVolumeFlagged;
  };

  const isLegitHub = (node: AccountNode): boolean =>
    node.role === 'merchant_hub' || node.role === 'payroll_hub';

  const visibleAccounts = allNodes.filter((node) => {
    if (!bankSet.has(node.bank)) return false;
    const flagged = isFlaggedInMode(node.id);
    if (!showSuspicious && flagged) return false;
    if (!showLegitimate && !flagged) return false;
    if (
      deviceFilter === 'linked_only' &&
      (riskResults[node.id]?.sharedDevicePeers ?? 0) === 0
    ) {
      return false;
    }

    if (visibilityFilter === 'flagged_only') {
      return flagged;
    }
    if (visibilityFilter === 'suspicious_and_hubs') {
      return flagged || isLegitHub(node);
    }
    return true;
  });

  const visibleIdSet = new Set(visibleAccounts.map((n) => n.id));
  const layoutEdges = allEdges.filter(
    (e) => visibleIdSet.has(e.source) && visibleIdSet.has(e.target)
  );
  const visibleEdges =
    maxTimeMins !== undefined
      ? layoutEdges.filter((e) => e.minutesFromStart <= maxTimeMins)
      : layoutEdges;

  let focusedNodeIds: Set<string> | null = null;
  const activeCluster: DetectedCluster | undefined = selectedClusterId
    ? clusters.find((c) => c.id === selectedClusterId)
    : undefined;

  if (storyHighlightNodeIds && storyHighlightNodeIds.length > 0) {
    focusedNodeIds = new Set(storyHighlightNodeIds);
  } else if (activeCluster) {
    focusedNodeIds = new Set(activeCluster.nodeIds);
    if (selectedNodeId) {
      focusedNodeIds.add(selectedNodeId);
    }
  } else if (selectedNodeId) {
    focusedNodeIds = new Set([selectedNodeId]);
    for (const e of visibleEdges) {
      if (e.source === selectedNodeId) focusedNodeIds.add(e.target);
      if (e.target === selectedNodeId) focusedNodeIds.add(e.source);
    }
  }
  const storyEdgeSet =
    storyHighlightEdgeIds && storyHighlightEdgeIds.length > 0
      ? new Set(storyHighlightEdgeIds)
      : null;

  const positions = computeConstellationPositions(
    visibleAccounts,
    layoutEdges,
    snapshot
  );

  const accountMap = new Map(visibleAccounts.map((a) => [a.id, a]));

  const flowNodes: Node<AccountNodeData>[] = visibleAccounts.map((acc) => {
    const pos = positions.get(acc.id) ?? { x: 0, y: 0 };
    const isDimmed = focusedNodeIds !== null && !focusedNodeIds.has(acc.id);

    return {
      id: acc.id,
      type: 'accountNode',
      position: pos,
      data: {
        account: acc,
        risk: riskResults[acc.id],
        viewMode,
        showGroundTruth,
        isSelected: selectedNodeId === acc.id,
        isDimmed,
      },
      style: {
        opacity: isDimmed ? 0.14 : 1,
        transition: 'opacity 200ms ease',
      },
    };
  });

  const flowEdges: Edge[] = visibleEdges.map((edge) => {
    const srcNode = accountMap.get(edge.source);
    const dstNode = accountMap.get(edge.target);
    const srcRisk = riskResults[edge.source];
    const dstRisk = riskResults[edge.target];

    const isFocusedEdge = storyEdgeSet
      ? storyEdgeSet.has(edge.id)
      : focusedNodeIds === null
        ? true
        : focusedNodeIds.has(edge.source) && focusedNodeIds.has(edge.target);

    let stroke = '#263247';
    let strokeWidth = 1.6;
    let animated = false;
    let showLabel = false;

    if (viewMode === 'vigil') {
      const bothMules = Boolean(srcRisk?.isFlagged && dstRisk?.isFlagged);
      const touchesLegitHub =
        (srcNode && isLegitHub(srcNode)) || (dstNode && isLegitHub(dstNode));

      if (bothMules) {
        stroke = '#FF5268';
        strokeWidth = 2.4;
        animated = focusedNodeIds !== null || maxTimeMins !== undefined;
        showLabel = focusedNodeIds !== null && isFocusedEdge;
      } else if (touchesLegitHub) {
        stroke = '#36E4B0';
        strokeWidth = 1.6;
        showLabel =
          focusedNodeIds !== null &&
          isFocusedEdge &&
          (selectedNodeId === edge.source || selectedNodeId === edge.target);
      }
    } else {
      const touchesNaiveFlag = Boolean(
        srcRisk?.naiveVolumeFlagged || dstRisk?.naiveVolumeFlagged
      );
      if (touchesNaiveFlag) {
        stroke = '#FFB454';
        strokeWidth = 2;
        animated = true;
        showLabel = focusedNodeIds !== null && isFocusedEdge;
      }
    }

    const opacity = focusedNodeIds !== null && !isFocusedEdge ? 0.08 : 1;
    const isRecentReplayEdge =
      maxTimeMins !== undefined &&
      maxTimeMins - edge.minutesFromStart >= 0 &&
      maxTimeMins - edge.minutesFromStart <= 10;

    const finalStroke =
      isRecentReplayEdge && stroke === '#263247' ? '#48B9FF' : stroke;
    const finalWidth = isRecentReplayEdge ? strokeWidth + 0.9 : strokeWidth;

    return {
      id: edge.id,
      type: 'default',
      source: edge.source,
      target: edge.target,
      animated: (animated || isRecentReplayEdge) && isFocusedEdge,
      label: showLabel ? formatAmountPill(edge.amount) : undefined,
      labelStyle: {
        fill: '#F4F7FB',
        fontSize: 10,
        fontWeight: 600,
      },
      labelBgStyle: {
        fill: '#0D1320',
        fillOpacity: 0.95,
        stroke: finalStroke,
        strokeWidth: 1,
      },
      labelBgPadding: [6, 3] as [number, number],
      labelBgBorderRadius: 6,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 13,
        height: 13,
        color: finalStroke,
      },
      style: {
        stroke: finalStroke,
        strokeWidth: finalWidth,
        opacity,
        transition: 'opacity 200ms ease, stroke 200ms ease',
      },
    };
  });

  if (showDeviceLinks) {
    const byDevice = new Map<string, AccountNode[]>();
    for (const acc of visibleAccounts) {
      if (acc.deviceHash) {
        const list = byDevice.get(acc.deviceHash) ?? [];
        list.push(acc);
        byDevice.set(acc.deviceHash, list);
      }
    }

    for (const [devHash, group] of byDevice.entries()) {
      if (group.length < 2) continue;
      const distinctBanks = new Set(group.map((n) => n.bank)).size;
      if (distinctBanks < 2) continue;

      for (let i = 0; i < group.length - 1; i++) {
        const a = group[i];
        const b = group[i + 1];
        const isFocused =
          focusedNodeIds === null
            ? true
            : focusedNodeIds.has(a.id) && focusedNodeIds.has(b.id);

        flowEdges.push({
          id: `dev-link-${devHash}-${i}`,
          source: a.id,
          target: b.id,
          type: 'default',
          animated: false,
          label:
            focusedNodeIds !== null && isFocused
              ? `Device ${devHash}`
              : undefined,
          labelStyle: {
            fill: '#48B9FF',
            fontSize: 9,
            fontWeight: 600,
          },
          labelBgStyle: {
            fill: '#0D1320',
            fillOpacity: 0.94,
            stroke: '#48B9FF',
            strokeWidth: 1,
          },
          labelBgPadding: [5, 2] as [number, number],
          labelBgBorderRadius: 4,
          style: {
            stroke: '#48B9FF',
            strokeWidth: 1.3,
            strokeDasharray: '4 4',
            opacity: focusedNodeIds !== null && !isFocused ? 0.1 : 0.55,
          },
        });
      }
    }
  }

  return { nodes: flowNodes, edges: flowEdges };
}
