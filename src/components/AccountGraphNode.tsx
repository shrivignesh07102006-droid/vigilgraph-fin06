'use client';

import { Handle, Node, NodeProps, Position } from '@xyflow/react';
import { Building2, Cpu, Landmark } from 'lucide-react';
import { AccountNodeData } from '@/lib/graphLayout';

function formatFlow(totalIn: number, totalOut: number): string {
  const total = totalIn + totalOut;
  if (total >= 1000) {
    return `$${(total / 1000).toFixed(1)}k`;
  }
  return `$${Math.round(total)}`;
}

export function AccountGraphNode({
  data,
}: NodeProps<Node<AccountNodeData>>) {
  const { account, risk, viewMode, showGroundTruth, isSelected } = data;

  const isLegitHub =
    account.role === 'merchant_hub' || account.role === 'payroll_hub';
  const isFlaggedInMode =
    viewMode === 'vigil' ? risk.isFlagged : risk.naiveVolumeFlagged;
  const isNaiveFalsePositiveOnHub =
    viewMode === 'naive' && isLegitHub && risk.naiveVolumeFlagged;

  let borderClass = 'border-[#263247]';
  let dotClass = 'bg-[#91A0B5]';
  let accentStrip = 'bg-[#263247]';

  if (isNaiveFalsePositiveOnHub) {
    borderClass = 'border-[#FFB454]';
    dotClass = 'bg-[#FFB454]';
    accentStrip = 'bg-[#FFB454]';
  } else if (isFlaggedInMode) {
    borderClass =
      viewMode === 'vigil' ? 'border-[#FF5268]/75' : 'border-[#FFB454]/75';
    dotClass = viewMode === 'vigil' ? 'bg-[#FF5268]' : 'bg-[#FFB454]';
    accentStrip = viewMode === 'vigil' ? 'bg-[#FF5268]' : 'bg-[#FFB454]';
  } else if (isLegitHub) {
    borderClass = 'border-[#36E4B0]/70';
    dotClass = 'bg-[#36E4B0]';
    accentStrip = 'bg-[#36E4B0]';
  }

  const ringClass = isSelected
    ? 'ring-2 ring-[#48B9FF] ring-offset-2 ring-offset-[#080B12]'
    : '';

  const txCount = risk.metrics.inDegree + risk.metrics.outDegree;

  return (
    <div
      className={`relative w-[244px] overflow-hidden rounded-xl border bg-[#141C2B]/95 px-4 py-3 shadow-xl transition-all hover:border-[#48B9FF]/80 ${borderClass} ${ringClass}`}
    >
      {/* Left Accent Strip */}
      <div className={`absolute top-0 bottom-0 left-0 w-1 ${accentStrip}`} />

      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-[#080B12] !bg-[#48B9FF]"
      />

      {/* Naive Mode False Positive Ribbon */}
      {isNaiveFalsePositiveOnHub && (
        <div className="absolute top-1.5 right-2 rounded bg-[#FFB454] px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[#080B12]">
          FALSE POSITIVE
        </div>
      )}

      {/* Optional Ground Truth Tiny Dot */}
      {showGroundTruth && (
        <div
          title={
            account.isGroundTruthMule
              ? `Ground Truth: Mule (${account.groundTruthPattern})`
              : 'Ground Truth: Legitimate Account'
          }
          className={`absolute top-1.5 left-2.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#080B12] text-[8px] font-bold ${
            account.isGroundTruthMule
              ? 'bg-[#FF5268] text-white'
              : 'bg-[#36E4B0] text-[#080B12]'
          }`}
        >
          {account.isGroundTruthMule ? 'M' : 'L'}
        </div>
      )}

      {/* Row 1: Status Dot + Account Label + Risk Score Pill */}
      <div
        className={`flex items-center justify-between gap-2 ${
          showGroundTruth ? 'pl-4' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
          <span className="truncate text-[13px] font-semibold text-[#F4F7FB]">
            {account.label}
          </span>
        </div>

        {!isNaiveFalsePositiveOnHub && (
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
              viewMode === 'vigil'
                ? risk.isFlagged
                  ? 'bg-[#FF5268]/15 text-[#FF5268]'
                  : 'bg-[#36E4B0]/15 text-[#36E4B0]'
                : risk.naiveVolumeFlagged
                  ? 'bg-[#FFB454]/15 text-[#FFB454]'
                  : 'bg-[#0D1320] text-[#91A0B5]'
            }`}
          >
            {viewMode === 'vigil'
              ? risk.riskScore
              : risk.naiveVolumeFlagged
                ? 'FP/!'
                : 'OK'}
          </span>
        )}
      </div>

      {/* Row 2: Readable Bank Name + Tx Count + Flow */}
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#91A0B5]">
        <span className="truncate font-medium">
          {account.bank} ·{' '}
          <span className="font-mono tabular-nums">{txCount}tx</span>
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          {account.role === 'merchant_hub' && (
            <Building2 className="h-3.5 w-3.5 text-[#36E4B0]" />
          )}
          {account.role === 'payroll_hub' && (
            <Landmark className="h-3.5 w-3.5 text-[#36E4B0]" />
          )}
          {risk.sharedDevicePeers > 0 && (
            <Cpu className="h-3.5 w-3.5 text-[#48B9FF]" />
          )}
          <span className="font-mono font-semibold tabular-nums text-[#F4F7FB]">
            {formatFlow(risk.metrics.totalInflow, risk.metrics.totalOutflow)}
          </span>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-[#080B12] !bg-[#48B9FF]"
      />
    </div>
  );
}
