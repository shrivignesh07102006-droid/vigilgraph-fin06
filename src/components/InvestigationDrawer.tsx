'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Sparkles,
  X,
} from 'lucide-react';
import { ThresholdCurvePoint } from '@/lib/detectionEngine';
import { buildAccountExplanation } from '@/lib/investigationHelpers';
import {
  AccountNode,
  AnalysisSnapshot,
  DetectedCluster,
  NodeRiskResult,
  TransactionEdge,
} from '@/lib/types';
import { ThresholdCurveChart } from './ThresholdCurveChart';

interface InvestigationDrawerProps {
  snapshot: AnalysisSnapshot;
  selectedAccount: AccountNode | null;
  selectedRisk: NodeRiskResult | null;
  selectedCluster: DetectedCluster | null;
  riskThreshold: number;
  hasGroundTruth: boolean;
  dataSourceLabel: string;
  thresholdCurve: ThresholdCurvePoint[];
  onCloseNode: () => void;
  onCloseCluster: () => void;
  onCloseAnalytics: () => void;
  onSelectAccount: (accountId: string) => void;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function fmtMoney(v: number): string {
  return `$${Math.round(v).toLocaleString('en-US')}`;
}

export function InvestigationDrawer({
  snapshot,
  selectedAccount,
  selectedRisk,
  selectedCluster,
  riskThreshold,
  hasGroundTruth,
  dataSourceLabel,
  thresholdCurve,
  onCloseNode,
  onCloseCluster,
  onCloseAnalytics,
  onSelectAccount,
}: InvestigationDrawerProps) {
  const [txTab, setTxTab] = useState<'incoming' | 'outgoing'>('incoming');

  const accountMap = useMemo(
    () => new Map(snapshot.nodes.map((n) => [n.id, n])),
    [snapshot.nodes]
  );

  const { incomingTxs, outgoingTxs, connectedAccounts } = useMemo(() => {
    if (!selectedAccount) {
      return {
        incomingTxs: [] as TransactionEdge[],
        outgoingTxs: [] as TransactionEdge[],
        connectedAccounts: [] as AccountNode[],
      };
    }
    const inc = snapshot.edges
      .filter((e) => e.target === selectedAccount.id)
      .sort((a, b) => a.minutesFromStart - b.minutesFromStart);
    const out = snapshot.edges
      .filter((e) => e.source === selectedAccount.id)
      .sort((a, b) => a.minutesFromStart - b.minutesFromStart);

    const peerIds = new Set<string>();
    inc.forEach((e) => peerIds.add(e.source));
    out.forEach((e) => peerIds.add(e.target));

    const peers = Array.from(peerIds)
      .map((id) => accountMap.get(id))
      .filter((a): a is AccountNode => a !== undefined);

    return {
      incomingTxs: inc,
      outgoingTxs: out,
      connectedAccounts: peers,
    };
  }, [selectedAccount, snapshot.edges, accountMap]);

  const explanation = useMemo(() => {
    if (!selectedAccount || !selectedRisk) return null;
    return buildAccountExplanation(selectedAccount, selectedRisk);
  }, [selectedAccount, selectedRisk]);

  const flaggedCount = useMemo(
    () =>
      snapshot.nodes.filter((n) => snapshot.riskResults[n.id]?.isFlagged)
        .length,
    [snapshot]
  );
  const suspiciousVolume = useMemo(
    () => snapshot.clusters.reduce((s, c) => s + c.totalVolume, 0),
    [snapshot.clusters]
  );
  const protectedHubCount = useMemo(
    () =>
      snapshot.nodes.filter(
        (n) =>
          (n.role === 'merchant_hub' || n.role === 'payroll_hub') &&
          !snapshot.riskResults[n.id]?.isFlagged
      ).length,
    [snapshot]
  );

  return (
    <aside className="animate-vg-drawer absolute top-3 right-3 bottom-3 z-20 flex w-[340px] flex-col overflow-y-auto rounded-2xl border border-[#263247] bg-[#0D1320]/95 p-4 shadow-2xl backdrop-blur-xl">
      {selectedAccount && selectedRisk && explanation ? (
        <div className="space-y-4">
          {/* Header */}
          <div className="flex items-start justify-between gap-2 border-b border-zinc-800/80 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-zinc-700/60 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                  {selectedAccount.bank}
                </span>
                <span className="font-mono text-[10px] text-zinc-500">
                  ID: {selectedAccount.id} · {selectedAccount.accountAgeDays}d
                </span>
              </div>
              <h2 className="mt-1.5 text-sm font-semibold text-zinc-100">
                {selectedAccount.label}
              </h2>
            </div>
            <button
              type="button"
              onClick={onCloseNode}
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              title="Close drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Risk Score & Classification */}
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Risk Classification</span>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  selectedRisk.isFlagged
                    ? 'bg-rose-500/15 text-rose-400'
                    : 'bg-emerald-500/15 text-emerald-400'
                }`}
              >
                {selectedRisk.riskLevel} · {selectedRisk.riskScore}/100
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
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

            {/* Signal Contribution Breakdown */}
            <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] tabular-nums">
              <span className="text-rose-400">
                Intrinsic: {selectedRisk.intrinsicScore}
              </span>
              <span className="text-zinc-300">
                +2-Hop GNN: +{selectedRisk.neighborContagionScore}
              </span>
              <span className="text-emerald-400">
                -Dampener: -{selectedRisk.dampenerOffset}
              </span>
              <span className="font-semibold text-zinc-100">
                = {selectedRisk.propagatedRiskScore}
              </span>
            </div>
          </div>

          {/* AI Investigation Explanation: Observed vs Inferred */}
          <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              AI Investigation Explanation
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">
              {explanation.summary}
            </p>

            <div className="space-y-1 border-t border-zinc-800/70 pt-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Observed Evidence
              </div>
              <ul className="space-y-1 text-[11px] text-zinc-300">
                {explanation.observedEvidence.map((item, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {explanation.inferredRisk.length > 0 && (
              <div className="space-y-1 border-t border-zinc-800/70 pt-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Inferred Graph Risk
                </div>
                <ul className="space-y-1 text-[11px] text-zinc-400">
                  {explanation.inferredRisk.map((item, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-rose-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Graph Telemetry & Shared Entity Footprint */}
          <div className="space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Telemetry &amp; Entity Footprint
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              {[
                {
                  label: 'Pass-Through Ratio',
                  value: `${Math.round(selectedRisk.metrics.passThroughRatio * 100)}%`,
                },
                {
                  label: 'Velocity / Avg Hold',
                  value:
                    selectedRisk.metrics.avgHoldTimeMins >= 999
                      ? 'N/A'
                      : `${selectedRisk.metrics.avgHoldTimeMins}m`,
                },
                {
                  label: 'Cross-Bank Links',
                  value: `${selectedRisk.metrics.crossBankCount} banks`,
                },
                {
                  label: 'Betweenness Centrality',
                  value: `${selectedRisk.betweennessCentrality}`,
                },
                {
                  label: 'Shared Device',
                  value: selectedAccount.deviceHash
                    ? `${selectedAccount.deviceHash} (${selectedRisk.sharedDevicePeers})`
                    : 'None',
                },
                {
                  label: 'IP Subnet',
                  value: selectedAccount.ipSubnet ?? 'N/A',
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-2"
                >
                  <div className="text-[10px] text-zinc-500">{item.label}</div>
                  <div className="mt-0.5 truncate font-mono text-[11px] font-semibold text-zinc-200">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Detection Reason Codes */}
          <div className="space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Reason Codes ({selectedRisk.reasonCodes.length})
            </div>
            {selectedRisk.reasonCodes.length === 0 ? (
              <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3 text-xs text-zinc-500">
                No risk signals or dampeners triggered.
              </div>
            ) : (
              <div className="space-y-1.5">
                {selectedRisk.reasonCodes.map((rc) => {
                  const isRisk = rc.type === 'risk';
                  return (
                    <div
                      key={rc.code}
                      className={`rounded-lg border p-2.5 text-xs ${
                        isRisk
                          ? 'border-rose-500/25 bg-rose-500/5'
                          : 'border-emerald-500/25 bg-emerald-500/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono text-[11px] font-semibold ${
                            isRisk ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {rc.code}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                            isRisk
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {rc.impact > 0 ? `+${rc.impact}` : rc.impact}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-400">
                        {rc.explanation}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Incoming / Outgoing Transactions */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Transactions
              </span>
              <div className="flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setTxTab('incoming')}
                  className={`rounded px-2 py-0.5 font-medium ${
                    txTab === 'incoming'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400'
                  }`}
                >
                  Incoming ({incomingTxs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTxTab('outgoing')}
                  className={`rounded px-2 py-0.5 font-medium ${
                    txTab === 'outgoing'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400'
                  }`}
                >
                  Outgoing ({outgoingTxs.length})
                </button>
              </div>
            </div>

            <div className="max-h-40 divide-y divide-zinc-800/70 overflow-y-auto rounded-xl border border-zinc-800/80 bg-zinc-950/70">
              {(txTab === 'incoming' ? incomingTxs : outgoingTxs).length ===
              0 ? (
                <div className="p-3 text-center text-[11px] text-zinc-500">
                  No {txTab} transactions.
                </div>
              ) : (
                (txTab === 'incoming' ? incomingTxs : outgoingTxs).map(
                  (tx) => {
                    const isIn = txTab === 'incoming';
                    const cpId = isIn ? tx.source : tx.target;
                    const cp = accountMap.get(cpId);
                    return (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => onSelectAccount(cpId)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] hover:bg-zinc-900"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {isIn ? (
                              <ArrowDownLeft className="h-3 w-3 shrink-0 text-emerald-400" />
                            ) : (
                              <ArrowUpRight className="h-3 w-3 shrink-0 text-rose-400" />
                            )}
                            <span className="truncate font-medium text-zinc-200">
                              {cp?.label ?? cpId}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-zinc-500">
                            {cp?.bank} · {tx.channel}
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono tabular-nums">
                          <div className="font-semibold text-zinc-200">
                            {fmtMoney(tx.amount)}
                          </div>
                          <div className="text-[10px] text-zinc-500">
                            T+{tx.minutesFromStart}m
                          </div>
                        </div>
                      </button>
                    );
                  }
                )
              )}
            </div>
          </div>

          {/* Connected Accounts */}
          {connectedAccounts.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Connected Accounts ({connectedAccounts.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {connectedAccounts.slice(0, 10).map((peer) => (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => onSelectAccount(peer.id)}
                    className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] text-zinc-300 hover:border-zinc-700 hover:text-white"
                  >
                    {peer.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : selectedCluster ? (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-zinc-800/80 pb-3">
            <div>
              <span className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-400">
                {selectedCluster.patternType}
              </span>
              <h2 className="mt-2 text-sm font-semibold text-zinc-100">
                {selectedCluster.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={onCloseCluster}
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="text-xs leading-relaxed text-zinc-400">
            {selectedCluster.summary}
          </p>

          <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[10px] text-zinc-500">Illicit Volume</div>
              <div className="mt-1 font-mono text-base font-semibold text-rose-400">
                {fmtMoney(selectedCluster.totalVolume)}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[10px] text-zinc-500">Avg Risk Score</div>
              <div className="mt-1 font-mono text-base font-semibold text-zinc-100">
                {selectedCluster.avgRiskScore}/100
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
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
                    onClick={() => onSelectAccount(nid)}
                    className="flex w-full items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-left text-xs transition hover:border-zinc-700"
                  >
                    <div>
                      <div className="font-medium text-zinc-200">
                        {acc.label}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {acc.bank} · {acc.deviceHash ?? 'No Device'}
                      </div>
                    </div>
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-rose-400">
                      {r.riskScore}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : !hasGroundTruth ? (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-zinc-800/80 pb-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Cpu className="h-4 w-4 text-emerald-400" />
                Unlabeled Discovery Mode
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Unsupervised graph discovery on {dataSourceLabel}.
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseAnalytics}
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[10px] text-zinc-500">Flagged Accounts</div>
              <div className="mt-1 font-mono text-xl font-semibold text-rose-400">
                {flaggedCount}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[10px] text-zinc-500">Detected Rings</div>
              <div className="mt-1 font-mono text-xl font-semibold text-zinc-100">
                {snapshot.clusters.length}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[10px] text-zinc-500">
                Suspicious Volume
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-zinc-100">
                {fmtMoney(suspiciousVolume)}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[10px] text-zinc-500">Safe Legit Hubs</div>
              <div className="mt-1 font-mono text-xl font-semibold text-emerald-400">
                {protectedHubCount}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-zinc-800/80 pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Activity className="h-4 w-4 text-emerald-400" />
              Benchmark Analytics
            </div>
            <button
              type="button"
              onClick={onCloseAnalytics}
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                VigilGraph AI
              </span>
              <span className="font-mono font-semibold tabular-nums text-emerald-400">
                F1 {pct(snapshot.vigilMetrics.f1Score)}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-xs tabular-nums">
              <div>
                <div className="text-[10px] text-zinc-500">Precision</div>
                <div className="font-mono font-semibold text-zinc-100">
                  {pct(snapshot.vigilMetrics.precision)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">Recall</div>
                <div className="font-mono font-semibold text-zinc-100">
                  {pct(snapshot.vigilMetrics.recall)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">FPR</div>
                <div className="font-mono font-semibold text-emerald-400">
                  {pct(snapshot.vigilMetrics.falsePositiveRate)}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-400">
                <AlertTriangle className="h-4 w-4" />
                Naive Baseline
              </span>
              <span className="font-mono font-semibold tabular-nums text-amber-400">
                F1 {pct(snapshot.naiveBaselineMetrics.f1Score)}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-xs tabular-nums">
              <div>
                <div className="text-[10px] text-zinc-500">Precision</div>
                <div className="font-mono font-semibold text-zinc-100">
                  {pct(snapshot.naiveBaselineMetrics.precision)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">Recall</div>
                <div className="font-mono font-semibold text-zinc-100">
                  {pct(snapshot.naiveBaselineMetrics.recall)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">FPR</div>
                <div className="font-mono font-semibold text-rose-400">
                  {pct(snapshot.naiveBaselineMetrics.falsePositiveRate)}
                </div>
              </div>
            </div>
          </div>

          <ThresholdCurveChart
            data={thresholdCurve}
            activeThreshold={riskThreshold}
          />
        </div>
      )}
    </aside>
  );
}
