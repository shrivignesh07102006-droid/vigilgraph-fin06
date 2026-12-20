'use client';

import React, { useMemo } from 'react';
import {
  ArrowRight,
  Building2,
  Landmark,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  TrendingUp,
} from 'lucide-react';
import { AnalysisSnapshot, DetectedCluster } from '@/lib/types';
import { CountUpNumber } from './CountUpNumber';

interface CommandCenterViewProps {
  snapshot: AnalysisSnapshot;
  dataSourceLabel: string;
  latencyMs: number;
  onInvestigateCluster: (clusterId: string) => void;
  onInvestigateAccount: (accountId: string) => void;
  onOpenPerformanceLab: () => void;
  onOpenLiveApi: () => void;
  onOpenStoryDemo: () => void;
}

function fmtMoney(v: number): string {
  return `$${Math.round(v).toLocaleString('en-US')}`;
}

function PatternMiniDiagram({
  type,
}: {
  type: 'smurfing' | 'layering' | 'cycle';
}) {
  if (type === 'smurfing') {
    return (
      <svg viewBox="0 0 120 44" className="h-10 w-24 shrink-0" aria-hidden="true">
        {[8, 22, 36].map((y) => (
          <g key={y}>
            <line
              x1="14"
              y1={y}
              x2="58"
              y2="22"
              stroke="#FF5268"
              strokeWidth="1.25"
              strokeOpacity="0.65"
            />
            <circle cx="12" cy={y} r="3" fill="#141C2B" stroke="#FF5268" strokeWidth="1.2" />
          </g>
        ))}
        <circle cx="60" cy="22" r="5" fill="#FF5268" fillOpacity="0.25" stroke="#FF5268" strokeWidth="1.5" />
        <line x1="65" y1="22" x2="104" y2="12" stroke="#FF5268" strokeWidth="1.25" />
        <line x1="65" y1="22" x2="104" y2="32" stroke="#FF5268" strokeWidth="1.25" />
        <circle cx="106" cy="12" r="3" fill="#141C2B" stroke="#48B9FF" strokeWidth="1.2" />
        <circle cx="106" cy="32" r="3" fill="#141C2B" stroke="#48B9FF" strokeWidth="1.2" />
      </svg>
    );
  }
  if (type === 'layering') {
    return (
      <svg viewBox="0 0 120 44" className="h-10 w-24 shrink-0" aria-hidden="true">
        {[12, 36, 60, 84, 108].map((x, idx) => (
          <g key={x}>
            {idx < 4 && (
              <line
                x1={x + 4}
                y1={idx % 2 === 0 ? 17 : 27}
                x2={x + 20}
                y2={idx % 2 === 0 ? 27 : 17}
                stroke="#FF5268"
                strokeWidth="1.3"
              />
            )}
            <circle
              cx={x}
              cy={idx % 2 === 0 ? 17 : 27}
              r="3.5"
              fill="#141C2B"
              stroke={idx === 0 || idx === 4 ? '#48B9FF' : '#FF5268'}
              strokeWidth="1.3"
            />
          </g>
        ))}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 44" className="h-10 w-24 shrink-0" aria-hidden="true">
      <path
        d="M 60 6 L 86 22 L 60 38 L 34 22 Z"
        fill="none"
        stroke="#FF5268"
        strokeWidth="1.3"
        strokeDasharray="3 2"
      />
      {[
        { x: 60, y: 6 },
        { x: 86, y: 22 },
        { x: 60, y: 38 },
        { x: 34, y: 22 },
      ].map((pt, i) => (
        <circle key={i} cx={pt.x} cy={pt.y} r="3.5" fill="#141C2B" stroke="#FF5268" strokeWidth="1.3" />
      ))}
    </svg>
  );
}

export function CommandCenterView({
  snapshot,
  dataSourceLabel,
  latencyMs,
  onInvestigateCluster,
  onInvestigateAccount,
  onOpenPerformanceLab,
  onOpenLiveApi,
  onOpenStoryDemo,
}: CommandCenterViewProps) {
  const nodeMap = useMemo(
    () => new Map(snapshot.nodes.map((n) => [n.id, n])),
    [snapshot.nodes]
  );

  const stats = useMemo(() => {
    const flaggedNodes = snapshot.nodes
      .filter((n) => snapshot.riskResults[n.id]?.isFlagged)
      .sort(
        (a, b) =>
          (snapshot.riskResults[b.id]?.riskScore ?? 0) -
          (snapshot.riskResults[a.id]?.riskScore ?? 0)
      );

    const legitHubs = snapshot.nodes.filter(
      (n) => n.role === 'merchant_hub' || n.role === 'payroll_hub'
    );
    const protectedHubs = legitHubs.filter(
      (n) => !snapshot.riskResults[n.id]?.isFlagged
    );

    const crossBankConnections = snapshot.edges.filter((e) => {
      const s = nodeMap.get(e.source);
      const d = nodeMap.get(e.target);
      return s && d && s.bank !== d.bank;
    }).length;

    const findCluster = (keyword: string): DetectedCluster | undefined =>
      snapshot.clusters.find((c) =>
        c.patternType.toLowerCase().includes(keyword)
      );

    const totalSuspiciousVolume = snapshot.clusters.reduce(
      (sum, c) => sum + c.totalVolume,
      0
    );

    return {
      flaggedNodes,
      legitHubs,
      protectedHubs,
      crossBankConnections,
      totalSuspiciousVolume,
      smurfCluster: findCluster('smurf'),
      layerCluster: findCluster('layer'),
      cycleCluster: findCluster('cycle'),
    };
  }, [snapshot, nodeMap]);

  const featuredCluster =
    stats.smurfCluster ?? snapshot.clusters[0] ?? null;

  const patternList = [
    {
      key: 'smurfing' as const,
      title: 'Smurfing Fan-In / Fan-Out',
      desc: 'Structured sub-threshold deposits funnelled into rapid cash-out accounts',
      cluster: stats.smurfCluster,
    },
    {
      key: 'layering' as const,
      title: 'Cross-Bank Layering Chain',
      desc: 'Multi-institution relay hops with <15m hold times and >94% pass-through',
      cluster: stats.layerCluster,
    },
    {
      key: 'cycle' as const,
      title: 'Circular Round-Trip Cycle',
      desc: 'Closed directed loop across 4 banks disguising origin of funds',
      cluster: stats.cycleCluster,
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[#080B12]">
      <div className="mx-auto max-w-[1320px] space-y-10 px-8 py-9 animate-vg-fade-up">
        {/* 1. Editorial Hero Split: Headline + 4 Distinctive Statistics */}
        <section className="grid grid-cols-1 items-end gap-10 border-b border-[#263247]/80 pb-9 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="inline-flex items-center gap-2.5 text-xs font-medium text-[#91A0B5]">
              <span className="h-2 w-2 rounded-full bg-[#36E4B0]" />
              <span className="tracking-wide uppercase">
                Live Graph Intelligence · {dataSourceLabel} ·{' '}
                <span className="font-mono text-[#36E4B0]">
                  {latencyMs.toFixed(1)}ms
                </span>
              </span>
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-[#F4F7FB] sm:text-5xl">
              See the money.
              <br />
              <span className="text-[#36E4B0]">Find the network.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#91A0B5]">
              VigilGraph traces cross-bank mule topologies in milliseconds while
              protecting high-volume retail merchants and payroll hubs from
              false-positive freezes.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (featuredCluster) onInvestigateCluster(featuredCluster.id);
                }}
                disabled={!featuredCluster}
                className="inline-flex items-center gap-2 rounded-lg bg-[#36E4B0] px-5 py-2.5 text-xs font-bold text-[#080B12] transition hover:brightness-110 disabled:opacity-40"
              >
                Launch Investigation
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onOpenStoryDemo}
                className="inline-flex items-center gap-2 rounded-lg border border-[#263247] bg-[#0D1320] px-4 py-2.5 text-xs font-semibold text-[#F4F7FB] transition hover:border-[#48B9FF]/60"
              >
                <PlayCircle className="h-4 w-4 text-[#48B9FF]" />
                Guided Money-Flow Demo
              </button>

              <button
                type="button"
                onClick={onOpenLiveApi}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-medium text-[#91A0B5] transition hover:text-[#F4F7FB]"
              >
                <Terminal className="h-4 w-4 text-[#36E4B0]" />
                Live Pre-Settlement API
              </button>
            </div>
          </div>

          {/* 4 Visually Distinctive Typographic Statistics */}
          <div className="grid grid-cols-2 divide-x divide-y divide-[#263247]/70 rounded-2xl border border-[#263247]/80 bg-[#0D1320]/70 lg:col-span-5">
            <div className="p-5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#91A0B5]">
                Accounts
              </div>
              <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[#F4F7FB]">
                <CountUpNumber value={snapshot.nodes.length} />
              </div>
              <div className="mt-1 text-[11px] text-[#91A0B5]">
                4 simulated banks
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#91A0B5]">
                Transactions
              </div>
              <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[#F4F7FB]">
                <CountUpNumber value={snapshot.edges.length} />
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-[#48B9FF]">
                {stats.crossBankConnections} cross-bank hops
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#91A0B5]">
                Mule Networks
              </div>
              <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[#FF5268]">
                <CountUpNumber value={snapshot.clusters.length} />
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-[#91A0B5]">
                {fmtMoney(stats.totalSuspiciousVolume)} traced
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#91A0B5]">
                Hubs Protected
              </div>
              <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[#36E4B0]">
                <CountUpNumber value={stats.protectedHubs.length} />
                <span className="text-lg text-[#91A0B5]">
                  /{stats.legitHubs.length}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-[#36E4B0]">
                0 false freezes
              </div>
            </div>
          </div>
        </section>

        {/* 2. Featured Threat Investigation + Pattern Visualization Previews */}
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Featured Threat Investigation */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#FF5268]/35 bg-[#0D1320] p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FF5268]">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Featured Threat Investigation
                </span>
                {featuredCluster && (
                  <span className="rounded bg-[#FF5268]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FF5268]">
                    AVG RISK {featuredCluster.avgRiskScore}/100
                  </span>
                )}
              </div>

              <h2 className="mt-3 text-xl font-bold text-[#F4F7FB]">
                {featuredCluster?.name ?? 'No Active Mule Clusters'}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#91A0B5]">
                {featuredCluster?.summary ??
                  'Upload a transaction ledger or inject a simulated mule ring to begin.'}
              </p>

              {featuredCluster && (
                <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[#263247]/80 py-4 text-xs tabular-nums">
                  <div>
                    <div className="text-[10px] text-[#91A0B5]">Accounts</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[#F4F7FB]">
                      {featuredCluster.nodeIds.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#91A0B5]">Banks</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[#48B9FF]">
                      {featuredCluster.banksInvolved.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#91A0B5]">Volume</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[#FF5268]">
                      {fmtMoney(featuredCluster.totalVolume)}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={!featuredCluster}
                onClick={() => {
                  if (featuredCluster) onInvestigateCluster(featuredCluster.id);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF5268] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
              >
                Investigate Featured Ring
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onOpenPerformanceLab}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#91A0B5] hover:text-[#F4F7FB]"
              >
                <TrendingUp className="h-3.5 w-3.5 text-[#36E4B0]" />
                Model Metrics
              </button>
            </div>
          </div>

          {/* Pattern Visualization Previews */}
          <div className="space-y-3 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F4F7FB]">
                Detected Cross-Bank Topologies
              </h2>
              <span className="text-xs text-[#91A0B5]">
                Select any pattern to focus its subgraph
              </span>
            </div>

            <div className="divide-y divide-[#263247]/80 overflow-hidden rounded-2xl border border-[#263247] bg-[#0D1320]">
              {patternList.map((item) => {
                const c = item.cluster;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={!c}
                    onClick={() => {
                      if (c) onInvestigateCluster(c.id);
                    }}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-[#141C2B] disabled:opacity-50"
                  >
                    <div className="flex items-center gap-4">
                      <div className="rounded-lg border border-[#263247] bg-[#080B12] p-1.5">
                        <PatternMiniDiagram type={item.key} />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#F4F7FB]">
                          {item.title}
                        </div>
                        <div className="mt-0.5 text-xs text-[#91A0B5]">
                          {item.desc}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-xs font-semibold text-[#FF5268]">
                        {c ? `${c.nodeIds.length} accts` : '0 accts'}
                      </div>
                      <div className="mt-0.5 text-xs text-[#91A0B5]">
                        {c ? fmtMoney(c.totalVolume) : '$0'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. Separate Legitimate Business Protection Section */}
        <section className="rounded-2xl border border-[#36E4B0]/30 bg-[#0D1320] p-6">
          <div className="flex flex-col justify-between gap-4 border-b border-[#263247]/80 pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#36E4B0]/15">
                <ShieldCheck className="h-5 w-5 text-[#36E4B0]" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#F4F7FB]">
                  Legitimate Business Protection (Zero False Freezes)
                </h2>
                <p className="text-xs text-[#91A0B5]">
                  VigilGraph distinguishes high-volume retail and payroll hubs
                  from mule aggregators using hold retention and settlement
                  cadence.
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-[#36E4B0]/35 bg-[#36E4B0]/10 px-3 py-1 font-mono text-[11px] font-semibold text-[#36E4B0]">
              {stats.protectedHubs.length}/{stats.legitHubs.length} HUBS SAFE
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {stats.legitHubs.map((hub) => {
              const r = snapshot.riskResults[hub.id];
              const dampeners = r.reasonCodes.filter(
                (rc) => rc.type === 'dampener'
              );
              const Icon =
                hub.role === 'merchant_hub' ? Building2 : Landmark;

              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => onInvestigateAccount(hub.id)}
                  className="flex items-start justify-between gap-4 rounded-xl border border-[#263247] bg-[#141C2B]/60 p-4 text-left transition hover:border-[#36E4B0]/60"
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-[#36E4B0]" />
                      <span className="text-sm font-semibold text-[#F4F7FB]">
                        {hub.label}
                      </span>
                      <span className="text-xs text-[#91A0B5]">
                        ({hub.bank})
                      </span>
                    </div>
                    <div className="text-xs tabular-nums text-[#91A0B5]">
                      Inflow {fmtMoney(r.metrics.totalInflow)} (
                      {r.metrics.inDegree} tx) · Outflow{' '}
                      {fmtMoney(r.metrics.totalOutflow)} ({r.metrics.outDegree}{' '}
                      tx) · Avg Hold {r.metrics.avgHoldTimeMins}m
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dampeners.map((d) => (
                        <span
                          key={d.code}
                          className="rounded bg-[#080B12] px-2 py-0.5 font-mono text-[10px] text-[#36E4B0]"
                        >
                          {d.code} ({d.impact})
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-mono">
                    <div className="rounded-md bg-[#36E4B0]/15 px-2.5 py-1 text-xs font-bold text-[#36E4B0]">
                      {r.riskScore}/100 SAFE
                    </div>
                    {r.naiveVolumeFlagged && (
                      <div className="mt-1.5 text-[10px] font-semibold text-[#FFB454]">
                        Naive: FALSE POSITIVE
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
