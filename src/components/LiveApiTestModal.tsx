'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { evaluateLiveTransfer } from '@/lib/detectionEngine';
import {
  AccountNode,
  BankId,
  LiveTransferEvaluation,
  TransactionEdge,
} from '@/lib/types';

interface LiveApiTestModalProps {
  isOpen: boolean;
  onClose: () => void;
  nodes: AccountNode[];
  edges: TransactionEdge[];
}

const BANKS: BankId[] = ['ApexBank', 'CrestBank', 'NovaTrust', 'MeridianPay'];

export function LiveApiTestModal({
  isOpen,
  onClose,
  nodes,
  edges,
}: LiveApiTestModalProps) {
  const [sourceId, setSourceId] = useState('smurf-agg-1');
  const [sourceBank, setSourceBank] = useState<BankId>('NovaTrust');
  const [targetId, setTargetId] = useState('smurf-cashout-1');
  const [targetBank, setTargetBank] = useState<BankId>('MeridianPay');
  const [amount, setAmount] = useState('9400');
  const [deviceHash, setDeviceHash] = useState('DEV-7C4E');
  const [ipSubnet, setIpSubnet] = useState('10.42.19.x');
  const [result, setResult] = useState<LiveTransferEvaluation | null>(null);

  const nodeMap = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes]
  );

  const relatedSuspiciousAccounts = useMemo(() => {
    if (!result) return [];
    const linked = new Set<string>();
    for (const e of edges) {
      if (e.source === sourceId || e.source === targetId) linked.add(e.target);
      if (e.target === sourceId || e.target === targetId) linked.add(e.source);
    }
    if (deviceHash.trim()) {
      for (const n of nodes) {
        if (n.deviceHash === deviceHash.trim()) linked.add(n.id);
      }
    }
    linked.delete(sourceId);
    linked.delete(targetId);
    return Array.from(linked)
      .map((id) => nodeMap.get(id))
      .filter((n): n is AccountNode => n !== undefined)
      .slice(0, 6);
  }, [result, edges, nodes, nodeMap, sourceId, targetId, deviceHash]);

  if (!isOpen) return null;

  const runProbe = (
    src = sourceId,
    dst = targetId,
    amt = Number(amount),
    dev = deviceHash
  ) => {
    const evaluation = evaluateLiveTransfer(nodes, edges, {
      sourceId: src.trim(),
      targetId: dst.trim(),
      amount: Number.isNaN(amt) || amt <= 0 ? 100 : amt,
      deviceHash: dev.trim() || undefined,
    });
    setResult(evaluation);
  };

  const handleSelectSource = (id: string) => {
    setSourceId(id);
    const found = nodeMap.get(id);
    if (found) {
      setSourceBank(found.bank);
      if (found.deviceHash) setDeviceHash(found.deviceHash);
      if (found.ipSubnet) setIpSubnet(found.ipSubnet);
    }
  };

  const handleSelectTarget = (id: string) => {
    setTargetId(id);
    const found = nodeMap.get(id);
    if (found) {
      setTargetBank(found.bank);
    }
  };

  const applyMulePreset = () => {
    const firstMule =
      nodes.find((n) => n.role === 'mule_aggregator') ?? nodes[0];
    const secondMule =
      nodes.find((n) => n.role === 'mule_layer') ?? nodes[1] ?? nodes[0];
    const src = firstMule?.id ?? 'smurf-agg-1';
    const dst = secondMule?.id ?? 'smurf-cashout-1';
    const dev = firstMule?.deviceHash ?? 'DEV-7C4E';
    setSourceId(src);
    setSourceBank(firstMule?.bank ?? 'NovaTrust');
    setTargetId(dst);
    setTargetBank(secondMule?.bank ?? 'MeridianPay');
    setAmount('9400');
    setDeviceHash(dev);
    setIpSubnet(firstMule?.ipSubnet ?? '10.42.19.x');
    runProbe(src, dst, 9400, dev);
  };

  const applyRetailPreset = () => {
    const buyer =
      nodes.find((n) => n.role === 'normal' && !n.isGroundTruthMule) ??
      nodes[0];
    const merchant =
      nodes.find((n) => n.role === 'merchant_hub') ?? nodes[0];
    const src = buyer?.id ?? 'user-1';
    const dst = merchant?.id ?? 'merchant-metromart';
    setSourceId(src);
    setSourceBank(buyer?.bank ?? 'ApexBank');
    setTargetId(dst);
    setTargetBank(merchant?.bank ?? 'ApexBank');
    setAmount('85');
    setDeviceHash(buyer?.deviceHash ?? 'DEV-USR-01');
    setIpSubnet(buyer?.ipSubnet ?? '192.168.51.x');
    runProbe(src, dst, 85, buyer?.deviceHash ?? 'DEV-USR-01');
  };

  const verdictLabel =
    result?.verdict === 'STEP_UP_REVIEW'
      ? 'REVIEW (STEP-UP)'
      : result?.verdict;

  const suggestedAction =
    result?.verdict === 'BLOCK'
      ? 'Freeze pre-settlement rail, hold funds, and escalate linked cluster for SAR brief.'
      : result?.verdict === 'STEP_UP_REVIEW'
        ? 'Trigger biometric / 2FA step-up challenge and verify device fingerprint before clearing.'
        : 'Clear settlement immediately; transaction aligns with normal/verified hub profile.';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10">
              <Terminal className="h-4 w-4 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Pre-Settlement Transaction Risk Tester
              </h2>
              <p className="text-[11px] text-zinc-400">
                Simulated pre-settlement decision using live{' '}
                <code>evaluateLiveTransfer()</code> (not a real banking
                authorization)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-zinc-400">
              Quick Presets:
            </span>
            <button
              type="button"
              onClick={applyMulePreset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Test Mule Hop ($9,400)
            </button>
            <button
              type="button"
              onClick={applyRetailPreset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Test Retail Purchase ($85)
            </button>
          </div>

          {/* Account & Transfer Inputs */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium text-zinc-400">
                Source Account
              </label>
              <select
                value={nodeMap.has(sourceId) ? sourceId : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    handleSelectSource(e.target.value);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
              >
                {nodes.slice(0, 30).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label} ({n.bank})
                  </option>
                ))}
                {!nodeMap.has(sourceId) && (
                  <option value="__custom__">Custom: {sourceId}</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400">
                Source Bank
              </label>
              <select
                value={sourceBank}
                onChange={(e) => setSourceBank(e.target.value as BankId)}
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
              >
                {BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400">
                Destination Account
              </label>
              <select
                value={nodeMap.has(targetId) ? targetId : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    handleSelectTarget(e.target.value);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
              >
                {nodes.slice(0, 30).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label} ({n.bank})
                  </option>
                ))}
                {!nodeMap.has(targetId) && (
                  <option value="__custom__">Custom: {targetId}</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400">
                Destination Bank
              </label>
              <select
                value={targetBank}
                onChange={(e) => setTargetBank(e.target.value as BankId)}
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
              >
                {BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400">
                Transaction Amount ($)
              </label>
              <input
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400">
                  Device Fingerprint
                </label>
                <input
                  type="text"
                  value={deviceHash}
                  onChange={(e) => setDeviceHash(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400">
                  IP Subnet
                </label>
                <input
                  type="text"
                  value={ipSubnet}
                  onChange={(e) => setIpSubnet(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1 sm:col-span-2">
              <button
                type="button"
                onClick={() => runProbe()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                <Play className="h-3.5 w-3.5" />
                Evaluate Pre-Settlement Risk
              </button>
            </div>
          </div>

          {/* Decision Output */}
          {result && (
            <div className="space-y-3">
              <div
                className={`flex items-start justify-between gap-3 rounded-xl border p-4 ${
                  result.verdict === 'BLOCK'
                    ? 'border-rose-500/40 bg-rose-500/10'
                    : result.verdict === 'STEP_UP_REVIEW'
                      ? 'border-amber-500/40 bg-amber-500/10'
                      : 'border-emerald-500/40 bg-emerald-500/10'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {result.verdict === 'BLOCK' ? (
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                  ) : result.verdict === 'STEP_UP_REVIEW' ? (
                    <Cpu className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                  )}
                  <div>
                    <div className="text-sm font-bold text-zinc-100">
                      SIMULATED DECISION: {verdictLabel}
                    </div>
                    <p className="mt-1 text-xs text-zinc-300">
                      {result.narrative}
                    </p>
                    <p className="mt-1.5 text-[11px] font-medium text-zinc-200">
                      Suggested Action: {suggestedAction}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono tabular-nums">
                  <div className="text-base font-bold text-zinc-100">
                    {result.riskScore}/100
                  </div>
                  <div className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                    <Zap className="h-3 w-3 text-emerald-400" />
                    {result.latencyMs} ms
                  </div>
                </div>
              </div>

              {result.triggeredSignals.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Triggered Reason Codes
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {result.triggeredSignals.map((sig) => (
                      <span
                        key={sig}
                        className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-300"
                      >
                        {sig}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {relatedSuspiciousAccounts.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Related Network / Device Accounts
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {relatedSuspiciousAccounts.map((acc) => (
                      <span
                        key={acc.id}
                        className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300"
                      >
                        {acc.label} ({acc.bank})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
