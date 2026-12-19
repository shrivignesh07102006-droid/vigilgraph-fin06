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
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  FileText,
  Filter,
  FlaskConical,
  Focus,
  Info,
  Network,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  X,
  Zap,
} from 'lucide-react';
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
import {
  appendMerchantHub,
  appendMuleRing,
  generateSyntheticNetwork,
  SyntheticNetworkData,
} from '@/lib/syntheticData';
import { AccountNode, BankId } from '@/lib/types';
import { AccountGraphNode, BANK_BADGE_STYLES } from './AccountGraphNode';
import { AuditExportModal } from './AuditExportModal';
import { DemoTourModal } from './DemoTourModal';
import { ThresholdCurveChart } from './ThresholdCurveChart';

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
  return `$${v.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function fmtDelta(current: number, baseline: number, inverse = false): string {
  const diff = (current - baseline) * 100;
  if (Math.abs(diff) < 0.05) return '0.0%';
  const sign = diff > 0 ? '+' : '';
  const good = inverse ? diff < 0 : diff > 0;
  return `${sign}${diff.toFixed(1)}%${good ? ' ✓' : ''}`;
}

interface ToastState {
  message: string;
  tone: 'emerald' | 'rose' | 'sky';
}

function WorkspaceInner() {
  const { fitView } = useReactFlow();

  const [network, setNetwork] = useState<SyntheticNetworkData>(() =>
    generateSyntheticNetwork({ seed: 4206 })
  );
  const [riskThreshold, setRiskThreshold] = useState<number>(60);
  const [latencyMs, setLatencyMs] = useState<number>(0.8);
  const [simSeedCounter, setSimSeedCounter] = useState<number>(1);

  const [viewMode, setViewMode] = useState<ViewMode>('vigil');
  const [visibilityFilter, setVisibilityFilter] =
    useState<VisibilityFilter>('all');
  const [selectedBanks, setSelectedBanks] = useState<BankId[]>(ALL_BANKS);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(
    null
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showGroundTruth, setShowGroundTruth] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isTourOpen, setIsTourOpen] = useState<boolean>(false);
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

  // Keep replayTimeMins clamped/synced when network expands while at max
  const prevMaxRef = useRef<number>(maxTimelineMins);
  useEffect(() => {
    if (replayTimeMins >= prevMaxRef.current) {
      setReplayTimeMins(maxTimelineMins);
    }
    prevMaxRef.current = maxTimelineMins;
  }, [maxTimelineMins, replayTimeMins]);

  // Replay animation loop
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

  // Run detection engine
  const snapshot = useMemo(
    () => analyzeTransactionNetwork(network.nodes, network.edges, riskThreshold),
    [network, riskThreshold]
  );

  // Measure real client-side latency when network or threshold changes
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
      }, 60);
    },
    [fitView]
  );

  const handleResetView = useCallback(() => {
    setSelectedClusterId(null);
    setSelectedNodeId(null);
    setTimeout(() => {
      fitView({ duration: 500, padding: 0.16 });
    }, 40);
  }, [fitView]);

  const handleResetNetwork = useCallback(() => {
    const fresh = generateSyntheticNetwork({ seed: 4206 });
    const freshMax = Math.ceil(
      Math.max(...fresh.edges.map((e) => e.minutesFromStart))
    );
    setNetwork(fresh);
    setRiskThreshold(60);
    setSelectedClusterId(null);
    setSelectedNodeId(null);
    setVisibilityFilter('all');
    setSelectedBanks(ALL_BANKS);
    setSearchQuery('');
    setIsPlaying(false);
    setReplayTimeMins(freshMax);
    showToast('Network reset to baseline 50-account simulation.', 'sky');
    setTimeout(() => {
      fitView({ duration: 500, padding: 0.16 });
    }, 60);
  }, [fitView, showToast]);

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
      `New cross-bank mule ring detected in ${dt}ms • ${legitHubFps} legit hub FPs`,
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
      `${newestMerchant?.label ?? 'Merchant'} scored ${mRisk?.riskLevel ?? 'LOW'} (${mRisk?.riskScore ?? 0}/100) • Naive Baseline: FALSE POSITIVE`,
      'emerald'
    );
  }, [network, simSeedCounter, riskThreshold, focusNodeIds, showToast]);

  const handleSelectCluster = useCallback(
    (clusterId: string) => {
      const cluster = snapshot.clusters.find((c) => c.id === clusterId);
      setSelectedClusterId(clusterId);
      setSelectedNodeId(null);
      if (cluster) {
        focusNodeIds(cluster.nodeIds);
      }
    },
    [snapshot.clusters, focusNodeIds]
  );

  const handleSelectNode = useCallback(
    (nodeId: string, focusCamera = false) => {
      setSelectedNodeId(nodeId);
      if (focusCamera) {
        setSelectedClusterId(null);
        focusNodeIds([nodeId]);
      }
    },
    [focusNodeIds]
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
          n.label.toLowerCase().includes(q) || n.bank.toLowerCase().includes(q)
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

  const selectedTransactions = useMemo(() => {
    if (!selectedNodeId) return [];
    return snapshot.edges
      .filter((e) => e.source === selectedNodeId || e.target === selectedNodeId)
      .sort((a, b) => a.minutesFromStart - b.minutesFromStart);
  }, [snapshot.edges, selectedNodeId]);

  const legitHubs = useMemo(
    () =>
      snapshot.nodes.filter(
        (n) => n.role === 'merchant_hub' || n.role === 'payroll_hub'
      ),
    [snapshot.nodes]
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      {/* Top Command Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800 bg-slate-900/90 px-4 py-2 backdrop-blur-md">
        {/* Brand + Synthetic Pill */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15">
              <Network className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-tight text-white">
                VigilGraph
              </span>
              <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                FIN06
              </span>
            </div>
          </div>

          <span className="hidden rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-300 2xl:inline-block">
            SYNTHETIC SIMULATION • DUMMY DATA ONLY
          </span>
        </div>

        {/* Engine Comparison Switcher */}
        <div className="flex items-center rounded-lg border border-slate-700/80 bg-slate-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode('vigil')}
            className={`rounded-md px-3 py-1 font-medium transition-all ${
              viewMode === 'vigil'
                ? 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-300 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            VigilGraph AI Engine
          </button>
          <button
            type="button"
            onClick={() => setViewMode('naive')}
            className={`rounded-md px-3 py-1 font-medium transition-all ${
              viewMode === 'naive'
                ? 'border border-amber-500/40 bg-amber-500/20 text-amber-300 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Naive Volume Baseline
          </button>
        </div>

        {/* Live KPI Strip + Latency + Ground Truth + SAR Export */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1">
            <span className="text-slate-400">Prec:</span>
            <span className="font-mono font-bold text-white">
              {pct(activeMetrics.precision)}
            </span>
            {viewMode === 'vigil' && (
              <span className="text-[10px] text-emerald-400">
                (
                {fmtDelta(
                  snapshot.vigilMetrics.precision,
                  snapshot.naiveBaselineMetrics.precision
                )}
                )
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1">
            <span className="text-slate-400">Rec:</span>
            <span className="font-mono font-bold text-white">
              {pct(activeMetrics.recall)}
            </span>
          </div>

          <div className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1 md:flex">
            <span className="text-slate-400">F1:</span>
            <span className="font-mono font-bold text-sky-400">
              {pct(activeMetrics.f1Score)}
            </span>
          </div>

          <div className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1 xl:flex">
            <span className="text-slate-400">FPR:</span>
            <span
              className={`font-mono font-bold ${
                activeMetrics.falsePositiveRate < 0.1
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {pct(activeMetrics.falsePositiveRate)}
            </span>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1">
            <span className="text-slate-400">Hub FPs:</span>
            <span
              className={`font-mono font-bold ${
                legitHubFps === 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {legitHubFps}
            </span>
          </div>

          <div
            title="Client-side graph analysis execution time"
            className="hidden items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] text-emerald-300 lg:flex"
          >
            <Zap className="h-3 w-3 text-emerald-400" />
            Latency: {latencyMs.toFixed(1)} ms
          </div>

          <button
            type="button"
            onClick={() => setShowGroundTruth((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
              showGroundTruth
                ? 'border-sky-500/50 bg-sky-500/20 text-sky-300'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Ground Truth
          </button>

          <button
            type="button"
            onClick={() => setIsTourOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 font-semibold text-violet-300 transition hover:bg-violet-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Demo Guide
          </button>

          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-300 transition hover:bg-sky-500/25"
          >
            <FileText className="h-3.5 w-3.5" />
            Export SAR Brief
          </button>
        </div>
      </header>

      {/* Main 3-Pane Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Sidebar: Simulator + Queue + Filters (~308px) */}
        <aside className="flex w-[308px] shrink-0 flex-col gap-4 overflow-y-auto border-r border-slate-800 bg-slate-900/75 p-4 backdrop-blur-md">
          {/* Live Stress-Test Simulator */}
          <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                <FlaskConical className="h-3.5 w-3.5 text-sky-400" />
                Live Stress-Test Simulator
              </span>
              <button
                type="button"
                onClick={handleResetNetwork}
                title="Reset network to initial 50-account state"
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-slate-600 hover:text-white"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleInjectMuleRing}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1.5 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/25"
              >
                <Plus className="h-3 w-3" />
                Inject Mule Ring
              </button>
              <button
                type="button"
                onClick={handleInjectMerchant}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1.5 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
              >
                <Store className="h-3 w-3" />
                Inject Merchant
              </button>
            </div>
          </section>

          {/* Dynamic Risk Threshold Slider */}
          <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
                Risk Threshold
              </span>
              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-300">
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
              className="w-full cursor-pointer accent-sky-400"
            />
            <div className="flex justify-between font-mono text-[9px] text-slate-500">
              <span>25 (Sensitive)</span>
              <span>60 (Default)</span>
              <span>90 (Strict)</span>
            </div>
          </section>

          {/* Clear Focus Banner */}
          {(selectedClusterId || selectedNodeId) && (
            <button
              type="button"
              onClick={handleResetView}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
            >
              <X className="h-3.5 w-3.5" />
              Clear Focus / Show Full Network
            </button>
          )}

          {/* Detected Suspicious Clusters */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              Suspicious Clusters ({snapshot.clusters.length})
            </div>

            <div className="space-y-2">
              {snapshot.clusters.map((cluster) => {
                const isActive = selectedClusterId === cluster.id;
                return (
                  <button
                    key={cluster.id}
                    type="button"
                    onClick={() => handleSelectCluster(cluster.id)}
                    className={`w-full rounded-xl border p-2.5 text-left transition-all ${
                      isActive
                        ? 'border-rose-500/70 bg-rose-500/10 shadow-md shadow-rose-950/30'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">
                        {cluster.name}
                      </span>
                      <span className="shrink-0 rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                        {cluster.avgRiskScore}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="rounded border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
                        {cluster.patternType}
                      </span>
                      <span className="font-mono">
                        {cluster.nodeIds.length} nodes ·{' '}
                        {fmtMoney(cluster.totalVolume)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {cluster.banksInvolved.map((b) => (
                        <span
                          key={b}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[9px] text-slate-300"
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${BANK_BADGE_STYLES[b].dot}`}
                          />
                          {b}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Legitimate Hub Guard (FP Proof) */}
          <section className="space-y-2 border-t border-slate-800 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Legitimate Hub Guard ({legitHubs.length})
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
                    className={`w-full rounded-xl border p-2.5 text-left transition-all ${
                      isSelected
                        ? 'border-emerald-500/70 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-100">
                        {hub.label}
                      </span>
                      <Focus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px]">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-semibold ${
                          r.isFlagged
                            ? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                            : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        Vigil: {r.riskScore}/100 {r.isFlagged ? 'FLAG' : 'SAFE'}
                      </span>
                      <span className="rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-300">
                        Naive: {r.naiveVolumeFlagged ? 'FP' : 'Clear'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Account Search + Filters */}
          <section className="space-y-3 border-t border-slate-800 pt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search account or bank..."
                className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pr-7 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500/60 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-2 right-2 text-slate-400 hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              {searchResults.length > 0 && (
                <div className="mt-1.5 space-y-1 rounded-lg border border-slate-800 bg-slate-950 p-1.5">
                  {searchResults.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        handleSelectNode(acc.id, true);
                        setSearchQuery('');
                      }}
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] hover:bg-slate-800"
                    >
                      <span className="truncate text-slate-200">
                        {acc.label}
                      </span>
                      <span className="ml-2 shrink-0 text-[10px] text-slate-400">
                        {acc.bank}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Filter className="h-3.5 w-3.5 text-sky-400" />
              Graph Filters
            </div>

            <div className="grid grid-cols-1 gap-1">
              {(
                [
                  { id: 'all', label: 'All Accounts' },
                  {
                    id: 'suspicious_and_hubs',
                    label: 'Suspicious + Legit Hubs',
                  },
                  { id: 'flagged_only', label: 'Flagged Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setVisibilityFilter(opt.id)}
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                    visibilityFilter === opt.id
                      ? 'border-sky-500/50 bg-sky-500/15 font-medium text-sky-300'
                      : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ALL_BANKS.map((bank) => {
                const active = selectedBanks.includes(bank);
                const style = BANK_BADGE_STYLES[bank];
                return (
                  <button
                    key={bank}
                    type="button"
                    onClick={() => toggleBank(bank)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? style.pill
                        : 'border-slate-800 bg-slate-950 text-slate-500 opacity-60'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                    {bank}
                  </button>
                );
              })}
            </div>
          </section>
        </aside>

        {/* Center Interactive Graph Canvas */}
        <main className="relative flex-1 bg-slate-950">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => handleSelectNode(node.id, false)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
            fitViewOptions={{ padding: 0.16 }}
            minZoom={0.2}
            maxZoom={1.8}
            proOptions={{ hideAttribution: true }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1}
              color="#1e293b"
            />
            <Controls className="!border-slate-700 !bg-slate-900 !text-slate-200 [&>button]:!border-slate-700 [&>button]:!bg-slate-900 [&>button]:!fill-slate-300 hover:[&>button]:!bg-slate-800" />
            <MiniMap
              pannable
              zoomable
              className="!border !border-slate-800 !bg-slate-900/90"
              maskColor="rgba(2, 6, 23, 0.72)"
              nodeColor={(n) => {
                const d = n.data as AccountNodeData | undefined;
                if (!d) return '#334155';
                if (viewMode === 'vigil') {
                  if (d.risk.isFlagged) return '#f43f5e';
                  if (
                    d.account.role === 'merchant_hub' ||
                    d.account.role === 'payroll_hub'
                  ) {
                    return '#10b981';
                  }
                  return '#475569';
                }
                return d.risk.naiveVolumeFlagged ? '#f59e0b' : '#475569';
              }}
            />
          </ReactFlow>

          {/* Auto-dismissing Toast */}
          {toast && (
            <div
              className={`absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border px-4 py-1.5 text-xs font-semibold shadow-xl backdrop-blur-md ${
                toast.tone === 'rose'
                  ? 'border-rose-500/50 bg-rose-950/90 text-rose-200'
                  : toast.tone === 'emerald'
                    ? 'border-emerald-500/50 bg-emerald-950/90 text-emerald-200'
                    : 'border-sky-500/50 bg-sky-950/90 text-sky-200'
              }`}
            >
              {toast.message}
            </div>
          )}

          {/* Top-Right Reset View Button */}
          <div className="pointer-events-none absolute top-3 right-3 z-10 flex gap-2">
            <button
              type="button"
              onClick={handleResetView}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 shadow-lg backdrop-blur-md transition hover:border-slate-600 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5 text-sky-400" />
              Reset View
            </button>
          </div>

          {/* Bottom-Center Money-Flow Time Replay Bar */}
          <div className="absolute bottom-14 left-1/2 z-10 flex w-[min(92%,520px)] -translate-x-1/2 items-center gap-3 rounded-full border border-slate-700/80 bg-slate-900/90 px-3.5 py-2 shadow-2xl backdrop-blur-md">
            <button
              type="button"
              onClick={handleToggleReplay}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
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
              className="h-1.5 flex-1 cursor-pointer accent-sky-400"
            />

            <div className="shrink-0 font-mono text-[11px] text-slate-300">
              <span className="font-semibold text-sky-300">
                T+{replayTimeMins}m
              </span>{' '}
              / T+{maxTimelineMins}m
              <span className="ml-2 text-slate-400">
                ({flowEdges.length}/{network.edges.length} txs)
              </span>
            </div>
          </div>

          {/* Bottom-Left Floating Legend */}
          <div className="pointer-events-none absolute bottom-3 left-14 z-10 rounded-xl border border-slate-800 bg-slate-900/85 px-3 py-1.5 text-[10px] text-slate-300 shadow-xl backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm border border-rose-400 bg-rose-500/30" />
                Flagged Mule
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm border border-emerald-400 bg-emerald-500/30" />
                Legit Hub (Safe)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-rose-500" />
                Mule Trail
              </span>
              <span className="text-slate-600">|</span>
              {ALL_BANKS.map((b) => (
                <span key={b} className="inline-flex items-center gap-1">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${BANK_BADGE_STYLES[b].dot}`}
                  />
                  {b}
                </span>
              ))}
            </div>
          </div>
        </main>

        {/* Right Sidebar: Explainable AI Inspector (~360px) */}
        <aside className="flex w-[360px] shrink-0 flex-col overflow-y-auto border-l border-slate-800 bg-slate-900/80 p-4 backdrop-blur-md">
          {selectedAccount && selectedRisk ? (
            <div className="space-y-5">
              {/* Node Header */}
              <div className="space-y-3 border-b border-slate-800 pb-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          BANK_BADGE_STYLES[selectedAccount.bank].pill
                        }`}
                      >
                        {selectedAccount.bank}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Age: {selectedAccount.accountAgeDays}d
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-base font-bold text-white">
                      {selectedAccount.label}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(null)}
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                    title="Close node inspector"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Risk Score Gauge */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">VigilGraph Risk Score</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        selectedRisk.isFlagged
                          ? 'border-rose-500/40 bg-rose-500/20 text-rose-300'
                          : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {selectedRisk.riskLevel} ({selectedRisk.riskScore}/100)
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        selectedRisk.riskScore >= riskThreshold
                          ? 'bg-rose-500'
                          : selectedRisk.riskScore >= 30
                            ? 'bg-amber-400'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${selectedRisk.riskScore}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      Ground Truth:{' '}
                      <strong
                        className={
                          selectedAccount.isGroundTruthMule
                            ? 'text-rose-300'
                            : 'text-emerald-300'
                        }
                      >
                        {selectedAccount.isGroundTruthMule
                          ? `Mule (${selectedAccount.groundTruthPattern})`
                          : 'Legitimate'}
                      </strong>
                    </span>
                    <span>
                      Naive:{' '}
                      <strong
                        className={
                          selectedRisk.naiveVolumeFlagged
                            ? 'text-amber-300'
                            : 'text-slate-300'
                        }
                      >
                        {selectedRisk.naiveVolumeFlagged ? 'Flagged' : 'Clear'}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Explainable Reason Codes Waterfall */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Explainable Reason Codes
                </h3>
                {selectedRisk.reasonCodes.length === 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-400">
                    No anomalous risk signals or hub dampeners triggered.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedRisk.reasonCodes.map((rc) => {
                      const isRisk = rc.type === 'risk';
                      return (
                        <div
                          key={rc.code}
                          className={`rounded-lg border p-2.5 text-xs ${
                            isRisk
                              ? 'border-rose-500/30 bg-rose-500/10'
                              : 'border-emerald-500/30 bg-emerald-500/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-mono text-[11px] font-bold ${
                                isRisk ? 'text-rose-300' : 'text-emerald-300'
                              }`}
                            >
                              {rc.code}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                                isRisk
                                  ? 'bg-rose-500/20 text-rose-200'
                                  : 'bg-emerald-500/20 text-emerald-200'
                              }`}
                            >
                              {rc.impact > 0 ? `+${rc.impact}` : rc.impact}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-300">
                            {rc.explanation}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Graph Telemetry Grid (2x4) */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Graph Telemetry
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    {
                      label: 'In-Degree',
                      value: `${selectedRisk.metrics.inDegree} tx`,
                    },
                    {
                      label: 'Out-Degree',
                      value: `${selectedRisk.metrics.outDegree} tx`,
                    },
                    {
                      label: 'Total Inflow',
                      value: fmtMoney(selectedRisk.metrics.totalInflow),
                    },
                    {
                      label: 'Total Outflow',
                      value: fmtMoney(selectedRisk.metrics.totalOutflow),
                    },
                    {
                      label: 'Pass-Through',
                      value: `${Math.round(
                        selectedRisk.metrics.passThroughRatio * 100
                      )}%`,
                    },
                    {
                      label: 'Avg Hold Time',
                      value:
                        selectedRisk.metrics.avgHoldTimeMins >= 999
                          ? 'N/A'
                          : `${selectedRisk.metrics.avgHoldTimeMins}m`,
                    },
                    {
                      label: 'Cross-Bank Count',
                      value: `${selectedRisk.metrics.crossBankCount} banks`,
                    },
                    {
                      label: 'Directed Cycle',
                      value: selectedRisk.metrics.inCycle ? 'Detected' : 'None',
                      highlight: selectedRisk.metrics.inCycle,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2"
                    >
                      <div className="text-[10px] text-slate-400">
                        {item.label}
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-xs font-semibold ${
                          item.highlight ? 'text-rose-400' : 'text-slate-100'
                        }`}
                      >
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Transactions Mini-Ledger */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Transaction Ledger ({selectedTransactions.length})
                </h3>
                <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950/70">
                  <div className="max-h-56 divide-y divide-slate-800/80 overflow-y-auto">
                    {selectedTransactions.map((tx) => {
                      const isIn = tx.target === selectedAccount.id;
                      const counterpartyId = isIn ? tx.source : tx.target;
                      const cp = accountMap.get(counterpartyId);
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {isIn ? (
                                <ArrowDownLeft className="h-3 w-3 shrink-0 text-emerald-400" />
                              ) : (
                                <ArrowUpRight className="h-3 w-3 shrink-0 text-rose-400" />
                              )}
                              <span className="truncate font-medium text-slate-200">
                                {cp?.label ?? counterpartyId}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                              <span>{cp?.bank}</span>
                              <span>·</span>
                              <span>{tx.channel}</span>
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono">
                            <div className="font-semibold text-slate-100">
                              {fmtMoney(tx.amount)}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              T+{tx.minutesFromStart}m
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : selectedCluster ? (
            <div className="space-y-5">
              <div className="border-b border-slate-800 pb-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                      {selectedCluster.patternType}
                    </span>
                    <h2 className="mt-2 text-base font-bold text-white">
                      {selectedCluster.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedClusterId(null)}
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  {selectedCluster.summary}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] text-slate-400">
                    Internal Illicit Volume
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-rose-300">
                    {fmtMoney(selectedCluster.totalVolume)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] text-slate-400">
                    Avg Cluster Risk
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-white">
                    {selectedCluster.avgRiskScore}/100
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Banks Crossed ({selectedCluster.banksInvolved.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCluster.banksInvolved.map((b) => (
                    <span
                      key={b}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${BANK_BADGE_STYLES[b].pill}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${BANK_BADGE_STYLES[b].dot}`}
                      />
                      {b}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Involved Accounts ({selectedCluster.nodeIds.length})
                </div>
                <div className="space-y-1.5">
                  {selectedCluster.nodeIds.map((nid) => {
                    const acc = accountMap.get(nid);
                    const r = snapshot.riskResults[nid];
                    if (!acc || !r) return null;
                    return (
                      <button
                        key={nid}
                        type="button"
                        onClick={() => handleSelectNode(nid, false)}
                        className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-left text-xs transition hover:border-slate-700 hover:bg-slate-900"
                      >
                        <div>
                          <div className="font-medium text-slate-100">
                            {acc.label}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {acc.bank} · {acc.role}
                          </div>
                        </div>
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-rose-300">
                          {r.riskScore}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Activity className="h-4 w-4 text-sky-400" />
                  Executive Metrics Comparison
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Click any node or cluster to inspect reason codes, or adjust
                  the Risk Threshold slider to calibrate Precision vs. Recall.
                </p>
              </div>

              {/* VigilGraph Card */}
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    VigilGraph AI Engine
                  </span>
                  <span className="font-mono text-xs font-bold text-emerald-300">
                    F1 {pct(snapshot.vigilMetrics.f1Score)}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded bg-slate-950/70 p-2">
                    <div className="text-[10px] text-slate-400">Precision</div>
                    <div className="font-mono font-bold text-white">
                      {pct(snapshot.vigilMetrics.precision)}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950/70 p-2">
                    <div className="text-[10px] text-slate-400">Recall</div>
                    <div className="font-mono font-bold text-white">
                      {pct(snapshot.vigilMetrics.recall)}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950/70 p-2">
                    <div className="text-[10px] text-slate-400">FPR</div>
                    <div className="font-mono font-bold text-emerald-400">
                      {pct(snapshot.vigilMetrics.falsePositiveRate)}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950/70 p-2">
                    <div className="text-[10px] text-slate-400">
                      TP / FP / TN / FN
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-200">
                      {snapshot.vigilMetrics.tp} / {snapshot.vigilMetrics.fp} /{' '}
                      {snapshot.vigilMetrics.tn} / {snapshot.vigilMetrics.fn}
                    </div>
                  </div>
                </div>
              </div>

              {/* Naive Baseline Card */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    Naive Volume Baseline
                  </span>
                  <span className="font-mono text-xs font-bold text-amber-300">
                    F1 {pct(snapshot.naiveBaselineMetrics.f1Score)}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded bg-slate-950/70 p-2">
                    <div className="text-[10px] text-slate-400">Precision</div>
                    <div className="font-mono font-bold text-white">
                      {pct(snapshot.naiveBaselineMetrics.precision)}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950/70 p-2">
                    <div className="text-[10px] text-slate-400">Recall</div>
                    <div className="font-mono font-bold text-white">
                      {pct(snapshot.naiveBaselineMetrics.recall)}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950/70 p-2">
                    <div className="text-[10px] text-slate-400">FPR</div>
                    <div className="font-mono font-bold text-rose-400">
                      {pct(snapshot.naiveBaselineMetrics.falsePositiveRate)}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950/70 p-2">
                    <div className="text-[10px] text-slate-400">
                      TP / FP / TN / FN
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-200">
                      {snapshot.naiveBaselineMetrics.tp} /{' '}
                      {snapshot.naiveBaselineMetrics.fp} /{' '}
                      {snapshot.naiveBaselineMetrics.tn} /{' '}
                      {snapshot.naiveBaselineMetrics.fn}
                    </div>
                  </div>
                </div>
              </div>

              {/* Threshold Calibration Chart */}
              <ThresholdCurveChart
                data={thresholdCurve}
                activeThreshold={riskThreshold}
              />

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400">
                <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Info className="h-3.5 w-3.5 text-sky-400" />
                  Demo Tip
                </div>
                <p className="mt-1 leading-relaxed">
                  Click <strong className="text-sky-300">▶ Replay</strong> on
                  the bottom timeline to watch cross-bank mule trails unfold, or{' '}
                  <strong className="text-rose-300">+ Inject Mule Ring</strong>{' '}
                  to stress-test live detection.
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* SAR / Compliance Audit Export Modal */}
      <AuditExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        snapshot={snapshot}
        riskThreshold={riskThreshold}
        latencyMs={latencyMs}
      />

      {/* Judge Quick-Tour Modal */}
      <DemoTourModal
        isOpen={isTourOpen}
        onClose={() => setIsTourOpen(false)}
        onTryNaiveMode={() => {
          setViewMode('naive');
          showToast(
            'Switched to Naive Volume Baseline — notice the amber FALSE POSITIVE badges on MetroMart & TechCore.',
            'sky'
          );
        }}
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
