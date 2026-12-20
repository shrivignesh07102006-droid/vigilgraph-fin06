'use client';

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  generateSampleUploadCSV,
  ImportedDatasetResult,
  parseUploadedDataset,
} from '@/lib/datasetImporter';
import { BankId, TransactionChannel } from '@/lib/types';

export interface ManualTransactionInput {
  sourceId: string;
  sourceBank: BankId;
  targetId: string;
  targetBank: BankId;
  amount: number;
  minutesFromStart: number;
  channel: TransactionChannel;
  deviceId?: string;
  startFresh: boolean;
}

interface DataUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyUploadedDataset: (
    result: ImportedDatasetResult,
    fileName: string
  ) => void;
  onAddManualTransaction: (tx: ManualTransactionInput) => void;
}

const BANKS: BankId[] = ['ApexBank', 'CrestBank', 'NovaTrust', 'MeridianPay'];
const CHANNELS: TransactionChannel[] = [
  'INSTANT_TRANSFER',
  'BATCH_SETTLEMENT',
  'MERCHANT_PAY',
];

export function DataUploadModal({
  isOpen,
  onClose,
  onApplyUploadedDataset,
  onAddManualTransaction,
}: DataUploadModalProps) {
  const [activeTab, setActiveTab] = useState<'upload' | 'manual'>('upload');
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [parsed, setParsed] = useState<ImportedDatasetResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Manual Builder State
  const [sourceId, setSourceId] = useState('CUSTOM_SENDER_1');
  const [sourceBank, setSourceBank] = useState<BankId>('ApexBank');
  const [targetId, setTargetId] = useState('CUSTOM_RELAY_2');
  const [targetBank, setTargetBank] = useState<BankId>('NovaTrust');
  const [amount, setAmount] = useState('4800');
  const [minutesFromStart, setMinutesFromStart] = useState('15');
  const [channel, setChannel] =
    useState<TransactionChannel>('INSTANT_TRANSFER');
  const [deviceId, setDeviceId] = useState('');
  const [startFresh, setStartFresh] = useState(false);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    const text = await file.text();
    const res = parseUploadedDataset(text, file.name);
    setFileName(file.name);
    setParsed(res);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const downloadSample = (variant: 'unseen_mule_ring' | 'paysim_style') => {
    const csv = generateSampleUploadCSV(variant);
    const fname =
      variant === 'paysim_style'
        ? 'vigilgraph-paysim-sample.csv'
        : 'vigilgraph-unseen-ring-sample.csv';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amtNum = Number(amount);
    const minsNum = Number(minutesFromStart);
    if (!sourceId.trim() || !targetId.trim() || Number.isNaN(amtNum) || amtNum <= 0) {
      return;
    }
    onAddManualTransaction({
      sourceId: sourceId.trim(),
      sourceBank,
      targetId: targetId.trim(),
      targetBank,
      amount: amtNum,
      minutesFromStart: Number.isNaN(minsNum) ? 0 : Math.max(0, minsNum),
      channel,
      deviceId: deviceId.trim() || undefined,
      startFresh,
    });
    // Auto-shift source/target for rapid multi-hop manual chaining
    setSourceId(targetId.trim());
    setSourceBank(targetBank);
    setTargetId(`CUSTOM_HOP_${Math.floor(Math.random() * 90 + 10)}`);
    setMinutesFromStart(String((Number.isNaN(minsNum) ? 0 : minsNum) + 7));
    setStartFresh(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/15">
              <FileSpreadsheet className="h-4 w-4 text-sky-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Custom Dataset Ingestion &amp; Manual Builder
              </h2>
              <p className="text-[11px] text-slate-400">
                Run VigilGraph live on unseen CSV / JSON ledgers or craft custom
                cross-bank hops
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/50 px-5 pt-2">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`border-b-2 px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'upload'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Upload Transaction Ledger (CSV / JSON)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`border-b-2 px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'manual'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Manual Transaction Builder
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'upload' ? (
            <div className="space-y-4">
              {/* Sample Downloads */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs">
                <span className="text-slate-300">
                  Need a test file? Download &amp; edit in Excel/Notepad:
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadSample('unseen_mule_ring')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25"
                  >
                    <Download className="h-3 w-3" />
                    Download Sample CSV (Unseen Ring)
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadSample('paysim_style')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-300 hover:bg-violet-500/25"
                  >
                    <Download className="h-3 w-3" />
                    Download PaySim-Format CSV
                  </button>
                </div>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                  isDragging
                    ? 'border-sky-400 bg-sky-500/10'
                    : 'border-slate-700 bg-slate-950/60 hover:border-slate-600 hover:bg-slate-950'
                }`}
              >
                <Upload className="h-7 w-7 text-sky-400" />
                <p className="mt-2 text-xs font-semibold text-slate-200">
                  Drag &amp; drop a `.csv` or `.json` transaction file here, or
                  click to browse
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Auto-maps VigilGraph CSV, PaySim (`nameOrig`, `nameDest`,
                  `step`, `isFraud`), or JSON edge lists
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
              </div>

              {/* Parsed Preview */}
              {parsed && (
                <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-white">
                        {fileName}
                      </span>
                      <span className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                        {parsed.detectedFormat}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                          parsed.hasGroundTruthLabels
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {parsed.hasGroundTruthLabels
                          ? 'Evaluated Mode (Labels Detected)'
                          : 'Unlabeled Discovery Mode'}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-300">
                      {parsed.nodes.length} nodes · {parsed.edges.length} edges
                    </span>
                  </div>

                  {(parsed.warnings.length > 0 || parsed.rowErrors.length > 0) && (
                    <div className="space-y-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                        <div>{parsed.warnings.join(' ')}</div>
                      </div>
                      {parsed.rowErrors.length > 0 && (
                        <ul className="ml-6 list-disc space-y-0.5 font-mono text-[10px] text-rose-300">
                          {parsed.rowErrors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                    <span className="font-semibold text-zinc-300">
                      Column Mapping:
                    </span>
                    <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono">
                      source/nameOrig → Source
                    </span>
                    <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono">
                      target/nameDest → Target
                    </span>
                    <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono">
                      minutes/step → Time
                    </span>
                    <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono">
                      type/channel → Channel
                    </span>
                  </div>

                  {parsed.previewRows.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-slate-800">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-slate-800 bg-slate-900 text-slate-400">
                          <tr>
                            <th className="px-2.5 py-1.5">Source</th>
                            <th className="px-2.5 py-1.5">Target</th>
                            <th className="px-2.5 py-1.5">Amount</th>
                            <th className="px-2.5 py-1.5">Time</th>
                            <th className="px-2.5 py-1.5">Banks</th>
                            <th className="px-2.5 py-1.5">Channel</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 font-mono">
                          {parsed.previewRows.map((r, i) => (
                            <tr key={i} className="text-slate-200">
                              <td className="px-2.5 py-1.5">{r.source}</td>
                              <td className="px-2.5 py-1.5">{r.target}</td>
                              <td className="px-2.5 py-1.5">
                                ${r.amount.toLocaleString()}
                              </td>
                              <td className="px-2.5 py-1.5">
                                T+{r.minutesFromStart}m
                              </td>
                              <td className="px-2.5 py-1.5 text-[10px]">
                                {r.sourceBank} → {r.targetBank}
                              </td>
                              <td className="px-2.5 py-1.5 text-[10px]">
                                {r.channel}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={parsed.edges.length === 0}
                      onClick={() => {
                        onApplyUploadedDataset(parsed, fileName);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Run VigilGraph Engine on Uploaded Data
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
                <div className="text-xs text-slate-300">
                  Craft custom cross-bank transactions and immediately re-score
                  the graph.
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={startFresh}
                    onChange={(e) => setStartFresh(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  Start from Blank Canvas
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Source Account ID
                  </label>
                  <input
                    type="text"
                    required
                    value={sourceId}
                    onChange={(e) => setSourceId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Source Bank
                  </label>
                  <select
                    value={sourceBank}
                    onChange={(e) => setSourceBank(e.target.value as BankId)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    {BANKS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Target Account ID
                  </label>
                  <input
                    type="text"
                    required
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Target Bank
                  </label>
                  <select
                    value={targetBank}
                    onChange={(e) => setTargetBank(e.target.value as BankId)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    {BANKS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Amount ($)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Time Offset (mins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    required
                    value={minutesFromStart}
                    onChange={(e) => setMinutesFromStart(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Channel
                  </label>
                  <select
                    value={channel}
                    onChange={(e) =>
                      setChannel(e.target.value as TransactionChannel)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    {CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Optional Shared Device ID
                  </label>
                  <input
                    type="text"
                    value={deviceId}
                    onChange={(e) => setDeviceId(e.target.value)}
                    placeholder="e.g., dev-hash-9f2a"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  Auto-advances next hop so you can build multi-bank chains fast
                </span>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add &amp; Re-Score Network
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
