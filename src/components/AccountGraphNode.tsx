'use client';

import { Handle, Node, NodeProps, Position } from '@xyflow/react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { AccountNodeData } from '@/lib/graphLayout';
import { BankId } from '@/lib/types';

export const BANK_BADGE_STYLES: Record<
  BankId,
  { pill: string; dot: string }
> = {
  ApexBank: {
    pill: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
    dot: 'bg-cyan-400',
  },
  CrestBank: {
    pill: 'bg-violet-500/15 text-violet-300 border-violet-500/40',
    dot: 'bg-violet-400',
  },
  NovaTrust: {
    pill: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    dot: 'bg-amber-400',
  },
  MeridianPay: {
    pill: 'bg-pink-500/15 text-pink-300 border-pink-500/40',
    dot: 'bg-pink-400',
  },
};

function formatFlow(totalIn: number, totalOut: number): string {
  const total = totalIn + totalOut;
  if (total >= 1000) {
    return `$${(total / 1000).toFixed(1)}k`;
  }
  return `$${Math.round(total)}`;
}

function getShortRoleLabel(
  role: AccountNodeData['account']['role'],
  riskLevel: AccountNodeData['risk']['riskLevel']
): string {
  if (role === 'merchant_hub') return 'Merchant Hub';
  if (role === 'payroll_hub') return 'Payroll Hub';
  if (role === 'mule_aggregator') return 'Aggregator';
  if (role === 'mule_burner') return 'Burner';
  if (role === 'mule_layer') return 'Layer Node';
  return `${riskLevel} Risk`;
}

export function AccountGraphNode({
  data,
}: NodeProps<Node<AccountNodeData>>) {
  const { account, risk, viewMode, showGroundTruth, isSelected } = data;
  const bankStyle = BANK_BADGE_STYLES[account.bank];

  const isLegitHub =
    account.role === 'merchant_hub' || account.role === 'payroll_hub';
  const isFlaggedInMode =
    viewMode === 'vigil' ? risk.isFlagged : risk.naiveVolumeFlagged;
  const isNaiveFalsePositiveOnHub =
    viewMode === 'naive' && isLegitHub && risk.naiveVolumeFlagged;

  let borderClass = 'border-slate-700/80 bg-slate-900/90';
  if (isNaiveFalsePositiveOnHub) {
    borderClass =
      'border-amber-400 bg-slate-900/95 shadow-[0_0_18px_rgba(251,191,36,0.28)]';
  } else if (isFlaggedInMode) {
    borderClass =
      'border-rose-500/80 bg-slate-900/95 shadow-[0_0_18px_rgba(244,63,94,0.28)]';
  } else if (isLegitHub) {
    borderClass =
      'border-emerald-500/70 bg-slate-900/95 shadow-[0_0_16px_rgba(16,185,129,0.22)]';
  }

  const ringClass = isSelected
    ? 'ring-2 ring-sky-400 ring-offset-2 ring-offset-slate-950'
    : '';

  return (
    <div
      className={`relative w-[228px] rounded-xl border px-3 py-2.5 backdrop-blur-md transition-all ${borderClass} ${ringClass}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-slate-900 !bg-slate-400"
      />

      {/* Naive Mode False Positive Badge */}
      {isNaiveFalsePositiveOnHub && (
        <div className="absolute -top-2.5 right-2 rounded-full border border-amber-300/60 bg-amber-500 px-2 py-0.5 text-[9px] font-bold tracking-wider text-slate-950 shadow">
          FALSE POSITIVE
        </div>
      )}

      {/* Ground Truth Overlay Dot */}
      {showGroundTruth && (
        <div
          title={
            account.isGroundTruthMule
              ? `Ground Truth: Mule (${account.groundTruthPattern})`
              : 'Ground Truth: Legitimate Account'
          }
          className={`absolute -top-1.5 -left-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-slate-950 text-[8px] font-bold shadow ${
            account.isGroundTruthMule
              ? 'bg-rose-500 text-white'
              : 'bg-emerald-500 text-slate-950'
          }`}
        >
          {account.isGroundTruthMule ? 'M' : 'L'}
        </div>
      )}

      {/* Top row: Bank Pill + Status Icon */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${bankStyle.pill}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${bankStyle.dot}`} />
          {account.bank}
        </span>

        {isFlaggedInMode ? (
          <AlertTriangle
            className={`h-4 w-4 shrink-0 ${
              isNaiveFalsePositiveOnHub ? 'text-amber-400' : 'text-rose-400'
            }`}
          />
        ) : isLegitHub ? (
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
        ) : null}
      </div>

      {/* Account Label */}
      <div className="mt-1.5 truncate text-xs font-semibold text-slate-100">
        {account.label}
      </div>

      {/* Bottom row: Role + Score + Flow */}
      <div className="mt-2 flex items-center justify-between gap-1.5 text-[10px]">
        <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-slate-300">
          {getShortRoleLabel(account.role, risk.riskLevel)}
        </span>

        <div className="flex items-center gap-1.5 font-mono">
          <span
            className={`rounded px-1.5 py-0.5 font-semibold ${
              viewMode === 'vigil'
                ? risk.isFlagged
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-emerald-500/15 text-emerald-300'
                : risk.naiveVolumeFlagged
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-slate-800 text-slate-300'
            }`}
          >
            {viewMode === 'vigil'
              ? `${risk.riskScore}/100`
              : risk.naiveVolumeFlagged
                ? 'VOL FLAG'
                : 'CLEAR'}
          </span>
          <span className="text-slate-400">
            {formatFlow(risk.metrics.totalInflow, risk.metrics.totalOutflow)}
          </span>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-slate-900 !bg-slate-400"
      />
    </div>
  );
}
