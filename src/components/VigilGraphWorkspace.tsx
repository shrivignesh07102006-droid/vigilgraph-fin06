'use client';

import '@xyflow/react/dist/style.css';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import {
  Activity,
  BarChart3,
  Cpu,
  FileText,
  FlaskConical,
  GitBranch,
  LayoutDashboard,
  Network,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Store,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import { ImportedDatasetResult } from '@/lib/datasetImporter';
import {
  analyzeTransactionNetwork,
  computeThresholdCurve,
} from '@/lib/detectionEngine';
import {
  AccountNodeData,
  buildGraphElements,
  ViewMode,
  VisibilityFilter,
} from '@/lib/graphLayout';
import { buildPatternStories, PatternStory } from '@/lib/investigationHelpers';
import {
  appendMerchantHub,
  appendMuleRing,
  generateSyntheticNetwork,
  SyntheticNetworkData,
} from '@/lib/syntheticData';
import { AccountNode, BankId } from '@/lib/types';
import { AccountGraphNode } from './AccountGraphNode';
import { AuditExportModal } from './AuditExportModal';
import { CommandCenterView } from './CommandCenterView';
import { DataUploadModal, ManualTransactionInput } from './DataUploadModal';
import { DemoTourModal } from './DemoTourModal';
import { InvestigationDrawer } from './InvestigationDrawer';
import { LiveApiTestModal } from './LiveApiTestModal';
import { PerformanceLabView } from './PerformanceLabView';
import { StoryModeBar } from './StoryModeBar';

type WorkspaceTab = 'command_center' | 'network' | 'performance_lab';

const ALL_BANKS: BankId[] = [
  'ApexBank',
  'CrestBank',
  'NovaTrust',
  'MeridianPay',
];

const nodeTypes = {
  accountNode: AccountGraphNode,
};

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function fmtMoney(v: number): string {
  return `$${Math.round(v).toLocaleString('en-US')}`;
}

interface ToastState {
  message: string;
  tone: 'emerald' | 'rose' | 'zinc';
}

function WorkspaceInner() {
  const { fitView } = useReactFlow();

  const [activeWorkspace, setActiveWorkspace] =
    useState<WorkspaceTab>('command_center');
  const [network, setNetwork] = useState<SyntheticNetworkData>(() =>
    generateSyntheticNetwork({ seed: 4206 })
  );
  const [riskThreshold, setRiskThreshold] = useState<number>(60);
  const [latencyMs, setLatencyMs] = useState<number>(0.8);
  const [simSeedCounter, setSimSeedCounter] = useState<number>(1);

  // Network Investigation state
  const [leftTab, setLeftTab] = useState<'networks' | 'controls'>('networks');
  const [viewMode, setViewMode] = useState<ViewMode>('vigil');
  const [visibilityFilter, setVisibilityFilter] =
    useState<VisibilityFilter>('suspicious_and_hubs');
  const [selectedBanks, setSelectedBanks] = useState<BankId[]>(ALL_BANKS);
  const [showLegitimate, setShowLegitimate] = useState<boolean>(true);
  const [showSuspicious, setShowSuspicious] = useState<boolean>(true);
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'linked_only'>(
    'all'
  );
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(
    null
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState<boolean>(false);

  // Story Mode state
  const [isStoryModeOpen, setIsStoryModeOpen] = useState<boolean>(false);
  const [storyPatternId, setStoryPatternId] =
    useState<PatternStory['id']>('smurfing_ring');
  const [storyStepIndex, setStoryStepIndex] = useState<number>(0);

  const [showGroundTruth, setShowGroundTruth] = useState<boolean>(false);
  const [showDeviceLinks, setShowDeviceLinks] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isTourOpen, setIsTourOpen] = useState<boolean>(false);
  const [isUploadOpen, setIsUploadOpen] = useState<boolean>(false);
  const [isApiTestOpen, setIsApiTestOpen] = useState<boolean>(false);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>(
    'Synthetic Benchmark'
  );
  const [hasGroundTruth, setHasGroundTruth] = useState<boolean>(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Money-Flow Replay state
  const maxTimelineMins = useMemo(() => {
    if (network.edges.length === 0) return 360;
    return Math.ceil(
      Math.max(...network.edges.map((e) => e.minutesFromStart))
    );
  }, [network.edges]);

  const [replayTimeMins, setReplayTimeMins] = useState<number>(maxTimelineMins);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const prevMaxRef = useRef<number>(maxTimelineMins);
  useEffect(() => {
    if (replayTimeMins >= prevMaxRef.current) {
      setReplayTimeMins(maxTimelineMins);
    }
    prevMaxRef.current = maxTimelineMins;
  }, [maxTimelineMins, replayTimeMins]);

  useEffect(() => {
    if (!isPlaying) return;
    const stepSize = Math.max(4, Math.round(maxTimelineMins / 48));
    const interval = setInterval(() => {
      setReplayTimeMins((prev) => {
        const next = prev + stepSize;
        if (next >= maxTimelineMins) {
          setIsPlaying(false);
          return maxTimelineMins;
        }
        return next;
      });
    }, 120);
    return () => clearInterval(interval);
  }, [isPlaying, maxTimelineMins]);

  const showToast = useCallback(
    (message: string, tone: ToastState['tone'] = 'emerald') => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ message, tone });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
      }, 4200);
    },
    []
  );

  const snapshot = useMemo(
    () => analyzeTransactionNetwork(network.nodes, network.edges, riskThreshold),
    [network, riskThreshold]
  );

  useEffect(() => {
    const t0 = performance.now();
    analyzeTransactionNetwork(network.nodes, network.edges, riskThreshold);
    const dt = performance.now() - t0;
    setLatencyMs(Math.max(0.1, Math.round(dt * 10) / 10));
  }, [network, riskThreshold]);

  const thresholdCurve = useMemo(
    () => computeThresholdCurve(network.nodes, network.edges),
    [network]
  );

  const patternStories = useMemo(
    () => buildPatternStories(snapshot),
    [snapshot]
  );

  const activeStoryStep = useMemo(() => {
    if (!isStoryModeOpen) return null;
    const story =
      patternStories.find((s) => s.id === storyPatternId) ?? patternStories[0];
    if (!story) return null;
    return story.steps[Math.min(storyStepIndex, story.steps.length - 1)] ?? null;
  }, [isStoryModeOpen, patternStories, storyPatternId, storyStepIndex]);

  const isReplayActive = replayTimeMins < maxTimelineMins;

  const { nodes: flowNodes, edges: flowEdges } = useMemo(
    () =>
      buildGraphElements({
        snapshot,
        viewMode,
        visibilityFilter,
        selectedBanks,
        selectedClusterId,
        selectedNodeId,
        showGroundTruth,
        showDeviceLinks,
        showLegitimate,
        showSuspicious,
        deviceFilter,
        storyHighlightNodeIds: activeStoryStep?.highlightNodeIds ?? null,
        storyHighlightEdgeIds: activeStoryStep?.highlightEdgeIds ?? null,
        maxTimeMins: isReplayActive ? replayTimeMins : undefined,
      }),
    [
      snapshot,
      viewMode,
      visibilityFilter,
      selectedBanks,
      selectedClusterId,
      selectedNodeId,
      showGroundTruth,
      showDeviceLinks,
      showLegitimate,
      showSuspicious,
      deviceFilter,
      activeStoryStep,
      isReplayActive,
      replayTimeMins,
    ]
  );

  const accountMap = useMemo(
    () => new Map<string, AccountNode>(snapshot.nodes.map((n) => [n.id, n])),
    [snapshot.nodes]
  );

  const focusNodeIds = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      setTimeout(() => {
        fitView({
          nodes: ids.map((id) => ({ id })),
          duration: 500,
          padding: 0.28,
        });
      }, 80);
    },
    [fitView]
  );

  const handleResetView = useCallback(() => {
    setSelectedClusterId(null);
    setSelectedNodeId(null);
    setIsAnalyticsOpen(false);
    setIsStoryModeOpen(false);
    setIsPlaying(false);
    setReplayTimeMins(maxTimelineMins);
    setTimeout(() => {
      fitView({ duration: 500, padding: 0.2 });
    }, 60);
  }, [fitView, maxTimelineMins]);

  const handleResetNetwork = useCallback(() => {
    const fresh = generateSyntheticNetwork({ seed: 4206 });
    const freshMax = Math.ceil(
      Math.max(...fresh.edges.map((e) => e.minutesFromStart))
    );
    setNetwork(fresh);
    setRiskThreshold(60);
    setDataSourceLabel('Synthetic Benchmark');
    setHasGroundTruth(true);
    setSelectedClusterId(null);
    setSelectedNodeId(null);
    setIsAnalyticsOpen(false);
    setIsStoryModeOpen(false);
    setVisibilityFilter('suspicious_and_hubs');
    setSelectedBanks(ALL_BANKS);
    setShowLegitimate(true);
    setShowSuspicious(true);
    setDeviceFilter('all');
    setSearchQuery('');
    setIsPlaying(false);
    setReplayTimeMins(freshMax);
    showToast('Reset to 50-account synthetic benchmark.', 'zinc');
    setTimeout(() => {
      fitView({ duration: 500, padding: 0.2 });
    }, 60);
  }, [fitView, showToast]);

  const handleApplyUploadedDataset = useCallback(
    (result: ImportedDatasetResult, fileName: string) => {
      const t0 = performance.now();
      const nextSnap = analyzeTransactionNetwork(
        result.nodes,
        result.edges,
        riskThreshold
      );
      const dt = Math.max(0.1, Math.round((performance.now() - t0) * 10) / 10);
      const nextMax =
        result.edges.length > 0
          ? Math.ceil(Math.max(...result.edges.map((e) => e.minutesFromStart)))
          : 60;

      setNetwork({ nodes: result.nodes, edges: result.edges });
      setHasGroundTruth(result.hasGroundTruthLabels);
      setDataSourceLabel(`Uploaded: ${fileName}`);
      setLatencyMs(dt);
      setVisibilityFilter('all');
      setSelectedBanks(ALL_BANKS);
      setShowLegitimate(true);
      setShowSuspicious(true);
      setDeviceFilter('all');
      setSelectedNodeId(null);
      setIsStoryModeOpen(false);
      setIsPlaying(false);
      setReplayTimeMins(nextMax);
      setActiveWorkspace('network');

      if (nextSnap.clusters.length > 0) {
        setSelectedClusterId(nextSnap.clusters[0].id);
        focusNodeIds(nextSnap.clusters[0].nodeIds);
      } else {
        setSelectedClusterId(null);
        setTimeout(() => fitView({ duration: 500, padding: 0.2 }), 80);
      }

      const skipNote =
        result.skippedRowCount > 0
          ? ` (${result.skippedRowCount} invalid row(s) skipped)`
          : '';
      showToast(
        `Ingested ${result.nodes.length} accounts & ${result.edges.length} txs in ${dt}ms${skipNote}`,
        'emerald'
      );
    },
    [riskThreshold, focusNodeIds, fitView, showToast]
  );

  const handleAddManualTransaction = useCallback(
    (tx: ManualTransactionInput) => {
      const baseNodes = tx.startFresh ? [] : [...network.nodes];
      const baseEdges = tx.startFresh ? [] : [...network.edges];
      const nodeMap = new Map(baseNodes.map((n) => [n.id, n]));

      if (!nodeMap.has(tx.sourceId)) {
        const newSrc: AccountNode = {
          id: tx.sourceId,
          label: tx.sourceId,
          bank: tx.sourceBank,
          role: 'normal',
          isGroundTruthMule: false,
          groundTruthPattern: 'none',
          accountAgeDays: 18,
          avgBalance: 500,
          deviceHash: tx.deviceId,
        };
        baseNodes.push(newSrc);
        nodeMap.set(tx.sourceId, newSrc);
      } else if (tx.deviceId) {
        const idx = baseNodes.findIndex((n) => n.id === tx.sourceId);
        if (idx >= 0) {
          baseNodes[idx] = { ...baseNodes[idx], deviceHash: tx.deviceId };
        }
      }

      if (!nodeMap.has(tx.targetId)) {
        const isMerch = tx.channel === 'MERCHANT_PAY';
        const newDst: AccountNode = {
          id: tx.targetId,
          label: tx.targetId,
          bank: tx.targetBank,
          role: isMerch ? 'merchant_hub' : 'normal',
          isGroundTruthMule: false,
          groundTruthPattern: 'none',
          accountAgeDays: isMerch ? 365 : 20,
          avgBalance: isMerch ? 42000 : 400,
          deviceHash: tx.deviceId,
        };
        baseNodes.push(newDst);
      } else if (tx.deviceId) {
        const idx = baseNodes.findIndex((n) => n.id === tx.targetId);
        if (idx >= 0) {
          baseNodes[idx] = { ...baseNodes[idx], deviceHash: tx.deviceId };
        }
      }

      const newEdge = {
        id: `manual-tx-${baseEdges.length + 1}`,
        source: tx.sourceId,
        target: tx.targetId,
        amount: tx.amount,
        minutesFromStart: tx.minutesFromStart,
        timestamp: new Date(
          Date.parse('2026-12-20T08:00:00.000Z') + tx.minutesFromStart * 60_000
        ).toISOString(),
        channel: tx.channel,
      };
      const updatedEdges = [...baseEdges, newEdge];

      const t0 = performance.now();
      analyzeTransactionNetwork(baseNodes, updatedEdges, riskThreshold);
      const dt = Math.max(0.1, Math.round((performance.now() - t0) * 10) / 10);

      setNetwork({ nodes: baseNodes, edges: updatedEdges });
      if (tx.startFresh) {
        setHasGroundTruth(false);
        setDataSourceLabel('Custom Manual Network');
        setVisibilityFilter('all');
      }
      setLatencyMs(dt);
      setIsPlaying(false);
      const nextMax = Math.ceil(
        Math.max(...updatedEdges.map((e) => e.minutesFromStart))
      );
      setReplayTimeMins(nextMax);
      setActiveWorkspace('network');
      focusNodeIds([tx.sourceId, tx.targetId]);

      showToast(
        `Added ${tx.sourceId} → ${tx.targetId} ($${tx.amount.toLocaleString()}) in ${dt}ms`,
        'zinc'
      );
    },
    [network, riskThreshold, focusNodeIds, showToast]
  );

  const handleInjectMuleRing = useCallback(() => {
    const nextSeed = 7000 + simSeedCounter * 31;
    setSimSeedCounter((c) => c + 1);
    const updated = appendMuleRing(network.nodes, network.edges, nextSeed);

    const t0 = performance.now();
    const nextSnap = analyzeTransactionNetwork(
      updated.nodes,
      updated.edges,
      riskThreshold
    );
    const dt = Math.max(0.1, Math.round((performance.now() - t0) * 10) / 10);

    const legitHubFps = nextSnap.nodes.filter((n) => {
      if (n.role !== 'merchant_hub' && n.role !== 'payroll_hub') return false;
      return nextSnap.riskResults[n.id]?.isFlagged;
    }).length;

    const newestCluster = nextSnap.clusters[nextSnap.clusters.length - 1];
    setNetwork(updated);
    setLatencyMs(dt);
    setIsPlaying(false);
    const nextMax = Math.ceil(
      Math.max(...updated.edges.map((e) => e.minutesFromStart))
    );
    setReplayTimeMins(nextMax);

    if (newestCluster) {
      setSelectedClusterId(newestCluster.id);
      setSelectedNodeId(null);
      focusNodeIds(newestCluster.nodeIds);
    }

    showToast(
      `New mule ring detected in ${dt}ms • ${legitHubFps} legit hub FPs`,
      'rose'
    );
  }, [network, simSeedCounter, riskThreshold, focusNodeIds, showToast]);

  const handleInjectMerchant = useCallback(() => {
    const nextSeed = 9000 + simSeedCounter * 43;
    setSimSeedCounter((c) => c + 1);
    const updated = appendMerchantHub(network.nodes, network.edges, nextSeed);

    const t0 = performance.now();
    const nextSnap = analyzeTransactionNetwork(
      updated.nodes,
      updated.edges,
      riskThreshold
    );
    const dt = Math.max(0.1, Math.round((performance.now() - t0) * 10) / 10);

    const merchantNodes = nextSnap.nodes.filter(
      (n) => n.role === 'merchant_hub'
    );
    const newestMerchant = merchantNodes[merchantNodes.length - 1];
    const mRisk = newestMerchant
      ? nextSnap.riskResults[newestMerchant.id]
      : undefined;

    setNetwork(updated);
    setLatencyMs(dt);
    setIsPlaying(false);
    const nextMax = Math.ceil(
      Math.max(...updated.edges.map((e) => e.minutesFromStart))
    );
    setReplayTimeMins(nextMax);

    if (newestMerchant) {
      setSelectedClusterId(null);
      setSelectedNodeId(newestMerchant.id);
      focusNodeIds([newestMerchant.id]);
    }

    showToast(
      `${newestMerchant?.label ?? 'Merchant'} scored ${mRisk?.riskLevel ?? 'LOW'} (${mRisk?.riskScore ?? 0}/100) • Naive: FALSE POSITIVE`,
      'emerald'
    );
  }, [network, simSeedCounter, riskThreshold, focusNodeIds, showToast]);

  const handleSelectCluster = useCallback(
    (clusterId: string) => {
      const cluster = snapshot.clusters.find((c) => c.id === clusterId);
      setIsStoryModeOpen(false);
      setIsAnalyticsOpen(false);
      setDeviceFilter('all');
      setSelectedClusterId(clusterId);
      setSelectedNodeId(null);
      setActiveWorkspace('network');
      if (cluster) {
        focusNodeIds(cluster.nodeIds);
      }
    },
    [snapshot.clusters, focusNodeIds]
  );

  const handleSelectNode = useCallback(
    (nodeId: string, focusCamera = false) => {
      setIsStoryModeOpen(false);
      setIsAnalyticsOpen(false);
      setSelectedNodeId(nodeId);
      setActiveWorkspace('network');
      if (focusCamera) {
        setSelectedClusterId(null);
        focusNodeIds([nodeId]);
      }
    },
    [focusNodeIds]
  );

  const handleEnterInvestigationWorkspace = useCallback(() => {
    setActiveWorkspace('network');
    if (
      !selectedClusterId &&
      !selectedNodeId &&
      !isStoryModeOpen &&
      snapshot.clusters.length > 0
    ) {
      const primary = snapshot.clusters[0];
      setSelectedClusterId(primary.id);
      focusNodeIds(primary.nodeIds);
    }
  }, [
    selectedClusterId,
    selectedNodeId,
    isStoryModeOpen,
    snapshot.clusters,
    focusNodeIds,
  ]);

  const handleOpenStoryDemo = useCallback(() => {
    setActiveWorkspace('network');
    setSelectedClusterId(null);
    setSelectedNodeId(null);
    setIsAnalyticsOpen(false);
    setDeviceFilter('all');
    setStoryPatternId('smurfing_ring');
    setStoryStepIndex(0);
    setIsStoryModeOpen(true);
    const firstStory = patternStories[0];
    if (firstStory?.steps[0]) {
      focusNodeIds(firstStory.steps[0].highlightNodeIds);
    }
  }, [patternStories, focusNodeIds]);

  const handleStoryStepChange = useCallback(
    (nextIdx: number) => {
      setStoryStepIndex(nextIdx);
      const story =
        patternStories.find((s) => s.id === storyPatternId) ??
        patternStories[0];
      const step = story?.steps[nextIdx];
      if (step) {
        focusNodeIds(step.highlightNodeIds);
      }
    },
    [patternStories, storyPatternId, focusNodeIds]
  );

  const handleStoryPatternChange = useCallback(
    (pid: PatternStory['id']) => {
      setStoryPatternId(pid);
      setStoryStepIndex(0);
      const story = patternStories.find((s) => s.id === pid);
      if (story?.steps[0]) {
        focusNodeIds(story.steps[0].highlightNodeIds);
      }
    },
    [patternStories, focusNodeIds]
  );

  const toggleBank = useCallback((bank: BankId) => {
    setSelectedBanks((prev) => {
      if (prev.includes(bank)) {
        return prev.length > 1 ? prev.filter((b) => b !== bank) : prev;
      }
      return [...prev, bank];
    });
  }, []);

  const handleToggleReplay = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (replayTimeMins >= maxTimelineMins) {
      setReplayTimeMins(0);
    }
    setIsPlaying(true);
  }, [isPlaying, replayTimeMins, maxTimelineMins]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return snapshot.nodes
      .filter(
        (n) =>
          n.label.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q) ||
          n.bank.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [searchQuery, snapshot.nodes]);

  const activeMetrics =
    viewMode === 'vigil'
      ? snapshot.vigilMetrics
      : snapshot.naiveBaselineMetrics;

  const legitHubFps = useMemo(() => {
    return snapshot.nodes.filter((n) => {
      if (n.role !== 'merchant_hub' && n.role !== 'payroll_hub') return false;
      const r = snapshot.riskResults[n.id];
      return viewMode === 'vigil' ? r.isFlagged : r.naiveVolumeFlagged;
    }).length;
  }, [snapshot, viewMode]);

  const selectedCluster = selectedClusterId
    ? snapshot.clusters.find((c) => c.id === selectedClusterId) ?? null
    : null;
  const selectedAccount = selectedNodeId
    ? accountMap.get(selectedNodeId) ?? null
    : null;
  const selectedRisk = selectedNodeId
    ? snapshot.riskResults[selectedNodeId] ?? null
    : null;

  const legitHubs = useMemo(
    () =>
      snapshot.nodes.filter(
        (n) => n.role === 'merchant_hub' || n.role === 'payroll_hub'
      ),
    [snapshot.nodes]
  );

  const flaggedCount = useMemo(
    () =>
      snapshot.nodes.filter((n) => snapshot.riskResults[n.id]?.isFlagged)
        .length,
    [snapshot]
  );

  const suspiciousVolume = useMemo(
    () => snapshot.clusters.reduce((sum, c) => sum + c.totalVolume, 0),
    [snapshot.clusters]
  );

  // Hide right drawer until a user selects an account or explicitly opens Analytics
  const isDrawerOpen = Boolean(selectedAccount || isAnalyticsOpen);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#080B12] text-[#F4F7FB]">
      {/* ~64px Top Header */}
      <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#263247] bg-[#080B12] px-4">
        {/* Left: VigilGraph Identity + FIN06 */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#263247] bg-[#141C2B]">
              <Network className="h-4 w-4 text-[#36E4B0]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight text-[#F4F7FB]">
                  VigilGraph
                </span>
                <span className="rounded border border-[#263247] bg-[#0D1320] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#48B9FF]">
                  FIN06
                </span>
              </div>
              <div className="hidden text-[9px] tracking-wider text-[#91A0B5] xl:block">
                INTELLIGENCE
              </div>
            </div>
          </div>

          {dataSourceLabel !== 'Synthetic Benchmark' && (
            <div className="hidden items-center gap-1.5 rounded-full border border-[#263247] bg-[#0D1320] px-2.5 py-0.5 text-[11px] text-[#F4F7FB] 2xl:flex">
              <span className="max-w-[130px] truncate">{dataSourceLabel}</span>
              <button
                type="button"
                onClick={handleResetNetwork}
                className="rounded bg-[#141C2B] px-1.5 py-0.5 text-[10px] font-medium text-[#48B9FF] hover:bg-[#263247]"
              >
                Reset
              </button>
            </div>
          )}
        </div>

        {/* Center: 3 Main Workspace Tabs */}
        <nav className="flex items-center rounded-xl border border-[#263247] bg-[#0D1320] p-1 text-xs">
          <button
            type="button"
            onClick={() => setActiveWorkspace('command_center')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              activeWorkspace === 'command_center'
                ? 'bg-[#141C2B] text-[#F4F7FB] shadow-sm'
                : 'text-[#91A0B5] hover:text-[#F4F7FB]'
            }`}
          >
            <LayoutDashboard className="h-3.5 w-3.5 text-[#36E4B0]" />
            <span>Command Center</span>
          </button>
          <button
            type="button"
            onClick={handleEnterInvestigationWorkspace}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              activeWorkspace === 'network'
                ? 'bg-[#141C2B] text-[#F4F7FB] shadow-sm'
                : 'text-[#91A0B5] hover:text-[#F4F7FB]'
            }`}
          >
            <Network className="h-3.5 w-3.5 text-[#48B9FF]" />
            <span>Investigation</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspace('performance_lab')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              activeWorkspace === 'performance_lab'
                ? 'bg-[#141C2B] text-[#F4F7FB] shadow-sm'
                : 'text-[#91A0B5] hover:text-[#F4F7FB]'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5 text-[#36E4B0]" />
            <span>Performance Lab</span>
          </button>
        </nav>

        {/* Right: Global Search + Upload + Live API + Export Report + Guide */}
        <div className="flex items-center gap-1.5 text-xs">
          <div className="relative hidden xl:block">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#91A0B5]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Global search..."
              className="w-36 rounded-lg border border-[#263247] bg-[#0D1320] py-1.5 pr-6 pl-8 text-xs text-[#F4F7FB] placeholder:text-[#91A0B5] focus:w-44 focus:border-[#48B9FF] focus:outline-none transition-all"
            />
            {searchResults.length > 0 && (
              <div className="absolute top-9 right-0 z-50 w-64 space-y-1 rounded-xl border border-[#263247] bg-[#0D1320] p-1.5 shadow-2xl">
                {searchResults.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      handleSelectNode(acc.id, true);
                      setSearchQuery('');
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] hover:bg-[#141C2B]"
                  >
                    <span className="truncate font-medium text-[#F4F7FB]">
                      {acc.label}
                    </span>
                    <span className="ml-2 shrink-0 text-[10px] text-[#91A0B5]">
                      {acc.bank}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#263247] bg-[#0D1320] px-2.5 py-1.5 font-medium text-[#F4F7FB] transition hover:border-[#48B9FF]/60 hover:bg-[#141C2B]"
          >
            <Upload className="h-3.5 w-3.5 text-[#48B9FF]" />
            <span className="hidden lg:inline">Upload Dataset</span>
          </button>

          <button
            type="button"
            onClick={() => setIsApiTestOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#263247] bg-[#0D1320] px-2.5 py-1.5 font-medium text-[#F4F7FB] transition hover:border-[#36E4B0]/60 hover:bg-[#141C2B]"
          >
            <Terminal className="h-3.5 w-3.5 text-[#36E4B0]" />
            <span className="hidden lg:inline">Live API</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#263247] bg-[#0D1320] px-2.5 py-1.5 font-medium text-[#F4F7FB] transition hover:border-[#48B9FF]/60 hover:bg-[#141C2B]"
          >
            <FileText className="h-3.5 w-3.5 text-[#91A0B5]" />
            <span className="hidden lg:inline">Export Report</span>
          </button>

          <button
            type="button"
            onClick={() => setIsTourOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#263247] bg-transparent px-2.5 py-1.5 font-medium text-[#91A0B5] transition hover:border-[#263247] hover:bg-[#0D1320] hover:text-[#F4F7FB]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#36E4B0]" />
            <span className="hidden md:inline">Guide</span>
          </button>
        </div>
      </header>

      {/* Active Workspace Body */}
      {activeWorkspace === 'command_center' ? (
        <CommandCenterView
          snapshot={snapshot}
          dataSourceLabel={dataSourceLabel}
          latencyMs={latencyMs}
          onInvestigateCluster={handleSelectCluster}
          onInvestigateAccount={(id) => handleSelectNode(id, true)}
          onOpenPerformanceLab={() => setActiveWorkspace('performance_lab')}
          onOpenLiveApi={() => setIsApiTestOpen(true)}
          onOpenStoryDemo={handleOpenStoryDemo}
        />
      ) : activeWorkspace === 'performance_lab' ? (
        <PerformanceLabView
          snapshot={snapshot}
          thresholdCurve={thresholdCurve}
          riskThreshold={riskThreshold}
          onChangeThreshold={setRiskThreshold}
          hasGroundTruth={hasGroundTruth}
          dataSourceLabel={dataSourceLabel}
        />
      ) : (
        /* WORKSPACE B: NETWORK INVESTIGATION */
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* Left Sidebar (~268px Compact Investigation Navigator) */}
          <aside className="flex w-[268px] shrink-0 flex-col border-r border-[#263247] bg-[#0D1320]">
            <div className="grid grid-cols-2 border-b border-zinc-800/80 p-1.5 text-xs">
              <button
                type="button"
                onClick={() => setLeftTab('networks')}
                className={`rounded-md py-1.5 font-medium transition ${
                  leftTab === 'networks'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Detected Networks
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('controls')}
                className={`rounded-md py-1.5 font-medium transition ${
                  leftTab === 'controls'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Controls
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {leftTab === 'networks' ? (
                <>
                  {(selectedClusterId || selectedNodeId) && (
                    <button
                      type="button"
                      onClick={handleResetView}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/70 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                    >
                      <X className="h-3.5 w-3.5" />
                      Clear Focus
                    </button>
                  )}

                  {/* Detected Networks Navigator */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#91A0B5]">
                        Detected Networks
                      </span>
                      <span className="font-mono text-[10px] text-[#91A0B5]">
                        {snapshot.clusters.length} rings
                      </span>
                    </div>

                    <div className="divide-y divide-[#263247]/70 overflow-hidden rounded-xl border border-[#263247] bg-[#080B12]/70">
                      {snapshot.clusters.map((cluster) => {
                        const isActive =
                          selectedClusterId === cluster.id &&
                          deviceFilter === 'all';
                        const severity =
                          cluster.avgRiskScore >= 80 ? 'CRIT' : 'HIGH';
                        const PatternIcon = cluster.patternType
                          .toLowerCase()
                          .includes('cycle')
                          ? Activity
                          : cluster.patternType.toLowerCase().includes('smurf')
                            ? ShieldAlert
                            : GitBranch;
                        return (
                          <button
                            key={cluster.id}
                            type="button"
                            onClick={() => handleSelectCluster(cluster.id)}
                            className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition ${
                              isActive
                                ? 'bg-[#FF5268]/15'
                                : 'hover:bg-[#141C2B]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <PatternIcon
                                className={`h-4 w-4 shrink-0 ${
                                  isActive
                                    ? 'text-[#FF5268]'
                                    : 'text-[#91A0B5]'
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-medium text-[#F4F7FB]">
                                  {cluster.patternType}
                                </div>
                                <div className="text-[10px] tabular-nums text-[#91A0B5]">
                                  {cluster.nodeIds.length} accts ·{' '}
                                  {fmtMoney(cluster.totalVolume)}
                                </div>
                              </div>
                            </div>
                            <span className="shrink-0 rounded bg-[#FF5268]/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#FF5268]">
                              {severity}
                            </span>
                          </button>
                        );
                      })}

                      {/* Shared-Device Connections Navigator Item */}
                      <button
                        type="button"
                        onClick={() => {
                          const next =
                            deviceFilter === 'linked_only'
                              ? 'all'
                              : 'linked_only';
                          setDeviceFilter(next);
                          setSelectedClusterId(null);
                          setSelectedNodeId(null);
                          setVisibilityFilter(
                            next === 'linked_only'
                              ? 'all'
                              : 'suspicious_and_hubs'
                          );
                          setTimeout(
                            () => fitView({ duration: 450, padding: 0.16 }),
                            60
                          );
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition ${
                          deviceFilter === 'linked_only'
                            ? 'bg-[#48B9FF]/15'
                            : 'hover:bg-[#141C2B]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Cpu
                            className={`h-4 w-4 shrink-0 ${
                              deviceFilter === 'linked_only'
                                ? 'text-[#48B9FF]'
                                : 'text-[#91A0B5]'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-[#F4F7FB]">
                              Shared-Device Links
                            </div>
                            <div className="text-[10px] tabular-nums text-[#91A0B5]">
                              {
                                snapshot.nodes.filter(
                                  (n) =>
                                    (snapshot.riskResults[n.id]
                                      ?.sharedDevicePeers ?? 0) > 0
                                ).length
                              }{' '}
                              linked accts
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded bg-[#48B9FF]/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#48B9FF]">
                          {deviceFilter === 'linked_only' ? 'ON' : 'FILTER'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Legitimate Hub Guard */}
                  <div className="space-y-2.5 border-t border-zinc-800/80 pt-4">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Legitimate Hub Guard
                    </div>
                    <div className="space-y-2">
                      {legitHubs.map((hub) => {
                        const r = snapshot.riskResults[hub.id];
                        const isSelected = selectedNodeId === hub.id;
                        return (
                          <button
                            key={hub.id}
                            type="button"
                            onClick={() => handleSelectNode(hub.id, true)}
                            className={`w-full rounded-xl border p-3 text-left transition ${
                              isSelected
                                ? 'border-emerald-500/60 bg-emerald-500/10'
                                : 'border-zinc-800/90 bg-zinc-950/60 hover:border-zinc-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-medium text-zinc-100">
                                {hub.label}
                              </span>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                  r.isFlagged
                                    ? 'bg-rose-500/15 text-rose-400'
                                    : 'bg-emerald-500/15 text-emerald-400'
                                }`}
                              >
                                {r.isFlagged ? 'FLAG' : 'SAFE'}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                              <span className="tabular-nums">
                                Vigil: {r.riskScore}/100
                              </span>
                              <span
                                className={
                                  r.naiveVolumeFlagged
                                    ? 'font-medium text-amber-400'
                                    : 'text-zinc-500'
                                }
                              >
                                Naive: {r.naiveVolumeFlagged ? 'FP' : 'Clear'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Stress-Test Simulator */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                        Stress-Test Simulator
                      </span>
                      <button
                        type="button"
                        onClick={handleResetNetwork}
                        className="text-[11px] text-zinc-400 hover:text-zinc-200"
                      >
                        Graph Reset
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleInjectMuleRing}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20"
                      >
                        <Plus className="h-3 w-3" />
                        Mule Ring
                      </button>
                      <button
                        type="button"
                        onClick={handleInjectMerchant}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                      >
                        <Store className="h-3 w-3" />
                        Merchant
                      </button>
                    </div>
                  </div>

                  {/* Risk Threshold */}
                  <div className="space-y-2 border-t border-zinc-800/80 pt-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-300">
                        Risk Threshold
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-zinc-100">
                        {riskThreshold}/100
                      </span>
                    </div>
                    <input
                      type="range"
                      min={25}
                      max={90}
                      step={5}
                      value={riskThreshold}
                      onChange={(e) => setRiskThreshold(Number(e.target.value))}
                      className="w-full cursor-pointer accent-zinc-200"
                    />
                  </div>

                  {/* Search Accounts */}
                  <div className="space-y-2 border-t border-zinc-800/80 pt-4">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Search &amp; Filters
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-500" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search account ID or label..."
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pr-7 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute top-2 right-2 text-zinc-500 hover:text-zinc-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {searchResults.length > 0 && (
                        <div className="mt-1.5 space-y-1 rounded-lg border border-zinc-800 bg-zinc-950 p-1">
                          {searchResults.map((acc) => (
                            <button
                              key={acc.id}
                              type="button"
                              onClick={() => {
                                handleSelectNode(acc.id, true);
                                setSearchQuery('');
                              }}
                              className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] hover:bg-zinc-900"
                            >
                              <span className="truncate text-zinc-200">
                                {acc.label}
                              </span>
                              <span className="ml-2 shrink-0 text-[10px] text-zinc-500">
                                {acc.bank}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Visibility Presets */}
                    <div className="grid grid-cols-2 gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setVisibilityFilter('suspicious_and_hubs')
                        }
                        className={`rounded-lg border py-1.5 font-medium transition ${
                          visibilityFilter === 'suspicious_and_hubs'
                            ? 'border-zinc-700 bg-zinc-800 text-zinc-100'
                            : 'border-zinc-800/80 bg-zinc-950/60 text-zinc-400'
                        }`}
                      >
                        Focused
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibilityFilter('all')}
                        className={`rounded-lg border py-1.5 font-medium transition ${
                          visibilityFilter === 'all'
                            ? 'border-zinc-700 bg-zinc-800 text-zinc-100'
                            : 'border-zinc-800/80 bg-zinc-950/60 text-zinc-400'
                        }`}
                      >
                        All Accounts
                      </button>
                    </div>

                    {/* Bank Filters */}
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_BANKS.map((bank) => {
                        const active = selectedBanks.includes(bank);
                        return (
                          <button
                            key={bank}
                            type="button"
                            onClick={() => toggleBank(bank)}
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                              active
                                ? 'border-zinc-700/60 bg-zinc-800/80 text-zinc-200'
                                : 'border-zinc-800/80 bg-zinc-950 text-zinc-600'
                            }`}
                          >
                            {bank}
                          </button>
                        );
                      })}
                    </div>

                    {/* Show/Hide Legit, Suspicious, Device Filter */}
                    <div className="space-y-1.5 pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => setShowSuspicious((v) => !v)}
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5 text-zinc-300 hover:border-zinc-700"
                      >
                        <span>Suspicious Accounts</span>
                        <span className="font-mono text-[10px] text-rose-400">
                          {showSuspicious ? 'SHOW' : 'HIDE'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowLegitimate((v) => !v)}
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5 text-zinc-300 hover:border-zinc-700"
                      >
                        <span>Legitimate Accounts</span>
                        <span className="font-mono text-[10px] text-emerald-400">
                          {showLegitimate ? 'SHOW' : 'HIDE'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeviceFilter((f) =>
                            f === 'all' ? 'linked_only' : 'all'
                          )
                        }
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5 text-zinc-300 hover:border-zinc-700"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Cpu className="h-3 w-3 text-zinc-400" />
                          Device Fingerprint Filter
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {deviceFilter === 'linked_only' ? 'LINKED' : 'ALL'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeviceLinks((v) => !v)}
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5 text-zinc-300 hover:border-zinc-700"
                      >
                        <span>Device Link Wires</span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {showDeviceLinks ? 'ON' : 'OFF'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowGroundTruth((v) => !v)}
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5 text-zinc-300 hover:border-zinc-700"
                      >
                        <span>Ground Truth Dots</span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {showGroundTruth ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="border-t border-zinc-800/80 px-4 py-2 text-[10px] text-zinc-500">
              HACKDAY 2.0 • Synthetic Dummy Data
            </div>
          </aside>

          {/* Center Interactive Graph Canvas */}
          <main className="relative flex-1 bg-[#080B12]">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              onNodeClick={(_, node) => handleSelectNode(node.id, false)}
              onPaneClick={() => setSelectedNodeId(null)}
              fitView
              fitViewOptions={{ padding: 0.14 }}
              minZoom={0.3}
              maxZoom={1.8}
              proOptions={{ hideAttribution: true }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={24}
                size={1}
                color="#263247"
              />
              <Controls className="!border-[#263247] !bg-[#0D1320] !text-[#F4F7FB] [&>button]:!border-[#263247] [&>button]:!bg-[#0D1320] [&>button]:!fill-[#91A0B5] hover:[&>button]:!bg-[#141C2B]" />
              <MiniMap
                pannable
                zoomable
                className="!border !border-[#263247] !bg-[#0D1320]/90"
                maskColor="rgba(8, 11, 18, 0.72)"
                nodeColor={(n) => {
                  const d = n.data as AccountNodeData | undefined;
                  if (!d) return '#263247';
                  if (viewMode === 'vigil') {
                    if (d.risk.isFlagged) return '#FF5268';
                    if (
                      d.account.role === 'merchant_hub' ||
                      d.account.role === 'payroll_hub'
                    ) {
                      return '#36E4B0';
                    }
                    return '#48B9FF';
                  }
                  return d.risk.naiveVolumeFlagged ? '#FFB454' : '#263247';
                }}
              />
            </ReactFlow>

            {/* Top-Left Muted Single-Line Legend */}
            <div className="pointer-events-none absolute top-3.5 left-4 z-10 hidden items-center gap-3 text-[11px] text-zinc-500 xl:flex">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                Mule Ring
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Safe Hub
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 border-t border-dashed border-zinc-500" />
                Shared Device
              </span>
            </div>

            {/* Top-Center Floating KPI HUD + Mode Switcher + Story Mode */}
            <div className="absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-full border border-zinc-800 bg-[#111114]/90 px-4 py-1.5 text-xs shadow-2xl backdrop-blur-md">
              {/* VigilGraph vs Naive Toggle */}
              <div className="flex items-center rounded-full border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setViewMode('vigil')}
                  className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                    viewMode === 'vigil'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  VigilGraph AI
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('naive')}
                  className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                    viewMode === 'naive'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Naive Baseline
                </button>
              </div>

              <span className="h-3.5 w-px bg-zinc-800" />

              {hasGroundTruth ? (
                <>
                  <div className="flex items-center gap-1 tabular-nums">
                    <span className="text-zinc-500">Prec</span>
                    <span className="font-mono font-semibold text-emerald-400">
                      {pct(activeMetrics.precision)}
                    </span>
                  </div>
                  <div className="hidden items-center gap-1 tabular-nums sm:flex">
                    <span className="text-zinc-500">Rec</span>
                    <span className="font-mono font-semibold text-zinc-100">
                      {pct(activeMetrics.recall)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 tabular-nums">
                    <span className="text-zinc-500">Hub FPs</span>
                    <span
                      className={`font-mono font-semibold ${
                        legitHubFps === 0
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {legitHubFps}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1 tabular-nums">
                    <span className="text-zinc-500">Flagged</span>
                    <span className="font-mono font-semibold text-rose-400">
                      {flaggedCount}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 tabular-nums">
                    <span className="text-zinc-500">Vol</span>
                    <span className="font-mono font-semibold text-zinc-100">
                      {fmtMoney(suspiciousVolume)}
                    </span>
                  </div>
                </>
              )}

              <span className="h-3.5 w-px bg-zinc-800" />

              <button
                type="button"
                onClick={() => {
                  if (isStoryModeOpen) {
                    setIsStoryModeOpen(false);
                  } else {
                    handleOpenStoryDemo();
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  isStoryModeOpen
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <Sparkles className="h-3 w-3 text-emerald-400" />
                Story Mode
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsStoryModeOpen(false);
                  setSelectedClusterId(null);
                  setSelectedNodeId(null);
                  setIsAnalyticsOpen((v) => !v);
                }}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  isAnalyticsOpen && !selectedAccount
                    ? 'bg-[#141C2B] text-[#F4F7FB]'
                    : 'text-[#91A0B5] hover:text-[#F4F7FB]'
                }`}
              >
                <BarChart3 className="h-3 w-3" />
                Analytics
              </button>
            </div>

            {/* Interactive Money-Flow Story Mode Overlay */}
            {isStoryModeOpen && patternStories.length > 0 && (
              <StoryModeBar
                stories={patternStories}
                activePatternId={storyPatternId}
                stepIndex={storyStepIndex}
                onSelectPattern={handleStoryPatternChange}
                onChangeStep={handleStoryStepChange}
                onReplayPattern={() => {
                  setReplayTimeMins(0);
                  setIsPlaying(true);
                }}
                onClose={() => setIsStoryModeOpen(false)}
              />
            )}

            {/* Toast */}
            {toast && (
              <div
                className={`absolute bottom-16 left-1/2 z-20 -translate-x-1/2 rounded-full border px-4 py-1.5 text-xs font-medium shadow-xl backdrop-blur-md ${
                  toast.tone === 'rose'
                    ? 'border-rose-500/40 bg-zinc-900/95 text-rose-300'
                    : toast.tone === 'emerald'
                      ? 'border-emerald-500/40 bg-zinc-900/95 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900/95 text-zinc-200'
                }`}
              >
                {toast.message}
              </div>
            )}

            {/* Bottom-Center Timeline Control Pill */}
            <div className="absolute bottom-4 left-1/2 z-10 flex w-[min(92%,540px)] -translate-x-1/2 items-center gap-3 rounded-full border border-zinc-800 bg-[#111114]/90 px-3.5 py-2 shadow-2xl backdrop-blur-md">
              <button
                type="button"
                onClick={handleToggleReplay}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800/80 px-3 py-1 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3 w-3" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" />
                    Replay
                  </>
                )}
              </button>

              <input
                type="range"
                min={0}
                max={maxTimelineMins}
                step={1}
                value={replayTimeMins}
                onChange={(e) => {
                  setIsPlaying(false);
                  setReplayTimeMins(Number(e.target.value));
                }}
                className="h-1 flex-1 cursor-pointer accent-zinc-200"
              />

              <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">
                T+{replayTimeMins}m
              </span>

              <span className="h-3.5 w-px bg-zinc-800" />

              <button
                type="button"
                onClick={handleResetView}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-zinc-400 transition hover:text-zinc-100"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Timeline
              </button>
            </div>
          </main>

          {/* Slide-Over Right Investigation Drawer */}
          {isDrawerOpen && (
            <InvestigationDrawer
              snapshot={snapshot}
              selectedAccount={selectedAccount}
              selectedRisk={selectedRisk}
              selectedCluster={selectedCluster}
              riskThreshold={riskThreshold}
              hasGroundTruth={hasGroundTruth}
              dataSourceLabel={dataSourceLabel}
              thresholdCurve={thresholdCurve}
              onCloseNode={() => setSelectedNodeId(null)}
              onCloseCluster={() => setSelectedClusterId(null)}
              onCloseAnalytics={() => setIsAnalyticsOpen(false)}
              onSelectAccount={(id) => handleSelectNode(id, false)}
            />
          )}
        </div>
      )}

      {/* Modals */}
      <AuditExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        snapshot={snapshot}
        riskThreshold={riskThreshold}
        latencyMs={latencyMs}
      />

      <DemoTourModal
        isOpen={isTourOpen}
        onClose={() => setIsTourOpen(false)}
        onTryNaiveMode={() => {
          setActiveWorkspace('network');
          setViewMode('naive');
          showToast(
            'Switched to Naive Baseline — notice FALSE POSITIVE badges on MetroMart & TechCore.',
            'zinc'
          );
        }}
      />

      <DataUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onApplyUploadedDataset={handleApplyUploadedDataset}
        onAddManualTransaction={handleAddManualTransaction}
      />

      <LiveApiTestModal
        isOpen={isApiTestOpen}
        onClose={() => setIsApiTestOpen(false)}
        nodes={network.nodes}
        edges={network.edges}
      />
    </div>
  );
}

export function VigilGraphWorkspace() {
  return (
    <ReactFlowProvider>
      <WorkspaceInner />
    </ReactFlowProvider>
  );
}
