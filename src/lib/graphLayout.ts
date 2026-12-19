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
  maxTimeMins?: number;
}

const NODE_WIDTH = 228;
const NODE_HEIGHT = 108;

function formatAmountPill(amount: number): string {
  if (amount >= 1000) {
    return `$${(amount / 1000).toFixed(1)}k`;
  }
  return `$${Math.round(amount)}`;
}

export function buildGraphElements({
  snapshot,
  viewMode,
  visibilityFilter,
  selectedBanks,
  selectedClusterId,
  selectedNodeId,
  showGroundTruth,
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

  // 1. Filter visible nodes
  const visibleAccounts = allNodes.filter((node) => {
    if (!bankSet.has(node.bank)) return false;

    if (visibilityFilter === 'flagged_only') {
      return isFlaggedInMode(node.id);
    }
    if (visibilityFilter === 'suspicious_and_hubs') {
      return isFlaggedInMode(node.id) || isLegitHub(node);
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

  // 2. Determine focus / dimming set
  let focusedNodeIds: Set<string> | null = null;
  const activeCluster: DetectedCluster | undefined = selectedClusterId
    ? clusters.find((c) => c.id === selectedClusterId)
    : undefined;

  if (activeCluster) {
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

  // 3. Auto-layout with dagre
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: 'LR',
    nodesep: 70,
    ranksep: 110,
    marginx: 40,
    marginy: 40,
  });

  for (const acc of visibleAccounts) {
    dagreGraph.setNode(acc.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of layoutEdges) {
    dagreGraph.setEdge(edge.source, edge.target);
  }

  dagre.layout(dagreGraph);

  const accountMap = new Map(visibleAccounts.map((a) => [a.id, a]));

  const flowNodes: Node<AccountNodeData>[] = visibleAccounts.map((acc) => {
    const pos = dagreGraph.node(acc.id);
    const isDimmed =
      focusedNodeIds !== null && !focusedNodeIds.has(acc.id);

    return {
      id: acc.id,
      type: 'accountNode',
      position: {
        x: (pos?.x ?? 0) - NODE_WIDTH / 2,
        y: (pos?.y ?? 0) - NODE_HEIGHT / 2,
      },
      data: {
        account: acc,
        risk: riskResults[acc.id],
        viewMode,
        showGroundTruth,
        isSelected: selectedNodeId === acc.id,
        isDimmed,
      },
      style: {
        opacity: isDimmed ? 0.2 : 1,
        transition: 'opacity 200ms ease',
      },
    };
  });

  // 4. Build styled React Flow edges
  const flowEdges: Edge[] = visibleEdges.map((edge) => {
    const srcNode = accountMap.get(edge.source);
    const dstNode = accountMap.get(edge.target);
    const srcRisk = riskResults[edge.source];
    const dstRisk = riskResults[edge.target];

    const isFocusedEdge =
      focusedNodeIds === null
        ? true
        : focusedNodeIds.has(edge.source) && focusedNodeIds.has(edge.target);

    let stroke = '#334155';
    let strokeWidth = 1.25;
    let animated = false;
    let showLabel = false;

    if (viewMode === 'vigil') {
      const bothMules = Boolean(srcRisk?.isFlagged && dstRisk?.isFlagged);
      const touchesLegitHub =
        (srcNode && isLegitHub(srcNode)) || (dstNode && isLegitHub(dstNode));

      if (bothMules) {
        stroke = '#f43f5e';
        strokeWidth = 2.5;
        animated = true;
        showLabel = focusedNodeIds !== null && isFocusedEdge;
      } else if (touchesLegitHub) {
        stroke = '#10b981';
        strokeWidth = 1.6;
        showLabel =
          focusedNodeIds !== null &&
          isFocusedEdge &&
          (selectedNodeId === edge.source || selectedNodeId === edge.target);
      }
    } else {
      // Naive mode: highlight any edge touching a naiveVolumeFlagged node
      const touchesNaiveFlag = Boolean(
        srcRisk?.naiveVolumeFlagged || dstRisk?.naiveVolumeFlagged
      );
      if (touchesNaiveFlag) {
        stroke = '#f59e0b';
        strokeWidth = 2;
        animated = true;
        showLabel = focusedNodeIds !== null && isFocusedEdge;
      }
    }

    const opacity = focusedNodeIds !== null && !isFocusedEdge ? 0.15 : 1;
    const isRecentReplayEdge =
      maxTimeMins !== undefined &&
      maxTimeMins - edge.minutesFromStart >= 0 &&
      maxTimeMins - edge.minutesFromStart <= 10;

    const finalStroke =
      isRecentReplayEdge && stroke === '#334155' ? '#38bdf8' : stroke;
    const finalWidth = isRecentReplayEdge ? strokeWidth + 1.2 : strokeWidth;

    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      animated: (animated || isRecentReplayEdge) && isFocusedEdge,
      label: showLabel ? formatAmountPill(edge.amount) : undefined,
      labelStyle: {
        fill: '#f8fafc',
        fontSize: 10,
        fontWeight: 600,
      },
      labelBgStyle: {
        fill: '#0f172a',
        fillOpacity: 0.9,
        stroke: finalStroke,
        strokeWidth: 1,
      },
      labelBgPadding: [6, 3] as [number, number],
      labelBgBorderRadius: 6,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: finalStroke,
      },
      style: {
        stroke: finalStroke,
        strokeWidth: finalWidth,
        opacity,
        filter: isRecentReplayEdge
          ? `drop-shadow(0 0 6px ${finalStroke})`
          : undefined,
        transition: 'opacity 200ms ease, stroke 200ms ease',
      },
    };
  });

  return { nodes: flowNodes, edges: flowEdges };
}
