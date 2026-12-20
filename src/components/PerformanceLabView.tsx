'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Network,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { ThresholdCurvePoint } from '@/lib/detectionEngine';
import { AnalysisSnapshot, EvaluationMetrics } from '@/lib/types';
import { ThresholdCurveChart } from './ThresholdCurveChart';

interface PerformanceLabViewProps {
  snapshot: AnalysisSnapshot;
  thresholdCurve: ThresholdCurvePoint[];
  riskThreshold: number;
  onChangeThreshold: (t: number) => void;
  hasGroundTruth: boolean;
  dataSourceLabel: string;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function ModelTerminalCard({
  title,
  subtitle,
  metrics,
  merchantFps,
  accent,
}: {
  title: string;
  subtitle: string;
  metrics: EvaluationMetrics;
  merchantFps: number;
  accent: 'emerald' | 'warning';
}) {
  const isEmerald = accent === 'emerald';
  const accentHex = isEmerald ? '#36E4B0' : '#FFB454';

  return (
    <div
      className={`rounded-2xl border bg-[#0D1320] p-5 ${
        isEmerald ? 'border-[#36E4B0]/40' : 'border-[#FFB454]/40'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {isEmerald ? (
            <CheckCircle2 className="h-5 w-5 text-[#36E4B0]" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-[#FFB454]" />
          )}
          <div>
            <h3 className="text-sm font-semibold text-[#F4F7FB]">{title}</h3>
            <p className="text-[11px] text-[#91A0B5]">{subtitle}</p>
          </div>
        </div>
        <span
          className="rounded-md px-2.5 py-1 font-mono text-xs font-semibold tabular-nums"
          style={{
            backgroundColor: `${accentHex}20`,
            color: accentHex,
          }}
        >
          F1 {pct(metrics.f1Score)}
        </span>
      </div>

      {/* Large Precision & Recall Bars */}
      <div className="mt-5 grid grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#263247] bg-[#141C2B]/70 p-3.5">
          <div className="flex items-center justify-between text-[11px] text-[#91A0B5]">
            <span>Precision</span>
            <span className="font-mono font-bold text-[#F4F7FB]">
              {pct(metrics.precision)}
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#080B12]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.round(metrics.precision * 100)}%`,
                backgroundColor: accentHex,
              }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#263247] bg-[#141C2B]/70 p-3.5">
          <div className="flex items-center justify-between text-[11px] text-[#91A0B5]">
            <span>Recall</span>
            <span className="font-mono font-bold text-[#F4F7FB]">
              {pct(metrics.recall)}
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#080B12]">
            <div
              className="h-full rounded-full bg-[#48B9FF] transition-all duration-300"
              style={{ width: `${Math.round(metrics.recall * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* FPR & Legit Hub FPs */}
      <div className="mt-3 grid grid-cols-2 gap-4 text-xs tabular-nums">
        <div className="flex items-center justify-between rounded-xl border border-[#263247] bg-[#080B12] px-3.5 py-2.5">
          <span className="text-[#91A0B5]">False Positive Rate</span>
          <span
            className={`font-mono font-semibold ${
              metrics.falsePositiveRate < 0.1
                ? 'text-[#36E4B0]'
                : 'text-[#FF5268]'
            }`}
          >
            {pct(metrics.falsePositiveRate)}
          </span>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-[#263247] bg-[#080B12] px-3.5 py-2.5">
          <span className="text-[#91A0B5]">Merchant/Payroll FPs</span>
          <span
            className={`font-mono font-semibold ${
              merchantFps === 0 ? 'text-[#36E4B0]' : 'text-[#FFB454]'
            }`}
          >
            {merchantFps}
          </span>
        </div>
      </div>

      {/* 2x2 Confusion Matrix */}
      <div className="mt-4">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#91A0B5]">
          Confusion Matrix
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
          <div className="rounded-lg border border-[#36E4B0]/25 bg-[#36E4B0]/5 p-2.5">
            <div className="text-[10px] text-[#91A0B5]">
              Correct Detections (TP)
            </div>
            <div className="mt-0.5 font-mono text-base font-bold text-[#36E4B0]">
              {metrics.tp}
            </div>
          </div>
          <div className="rounded-lg border border-[#FF5268]/25 bg-[#FF5268]/5 p-2.5">
            <div className="text-[10px] text-[#91A0B5]">
              False Positives (FP)
            </div>
            <div className="mt-0.5 font-mono text-base font-bold text-[#FF5268]">
              {metrics.fp}
            </div>
          </div>
          <div className="rounded-lg border border-[#FFB454]/25 bg-[#FFB454]/5 p-2.5">
            <div className="text-[10px] text-[#91A0B5]">
              Missed Mules (FN)
            </div>
            <div className="mt-0.5 font-mono text-base font-bold text-[#FFB454]">
              {metrics.fn}
            </div>
          </div>
          <div className="rounded-lg border border-[#263247] bg-[#080B12] p-2.5">
            <div className="text-[10px] text-[#91A0B5]">
              Verified Legitimate (TN)
            </div>
            <div className="mt-0.5 font-mono text-base font-bold text-[#F4F7FB]">
              {metrics.tn}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PerformanceLabView({
  snapshot,
  thresholdCurve,
  riskThreshold,
  onChangeThreshold,
  hasGroundTruth,
  dataSourceLabel,
}: PerformanceLabViewProps) {
  const vigilHubFps = snapshot.nodes.filter(
    (n) =>
      (n.role === 'merchant_hub' || n.role === 'payroll_hub') &&
      snapshot.riskResults[n.id]?.isFlagged
  ).length;

  const naiveHubFps = snapshot.nodes.filter(
    (n) =>
      (n.role === 'merchant_hub' || n.role === 'payroll_hub') &&
      snapshot.riskResults[n.id]?.naiveVolumeFlagged
  ).length;

  return (
    <div className="flex-1 overflow-y-auto bg-[#080B12] px-6 py-7">
      <div className="mx-auto max-w-7xl space-y-6 animate-vg-fade-up">
        <div className="flex flex-col justify-between gap-4 border-b border-[#263247] pb-5 sm:flex-row sm:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#263247] bg-[#0D1320] px-3 py-1 font-mono text-[10px] font-semibold text-[#48B9FF]">
              INSTITUTIONAL MODEL EVALUATION TERMINAL • {dataSourceLabel}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#F4F7FB]">
              AI Performance Lab
            </h1>
            <p className="mt-1 text-sm text-[#91A0B5]">
              Real calculated metrics comparing VigilGraph&apos;s graph-AI
              engine against static volume/degree thresholds.
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-[#263247] bg-[#0D1320] px-4 py-3">
            <SlidersHorizontal className="h-4 w-4 text-[#48B9FF]" />
            <div>
              <div className="text-[11px] text-[#91A0B5]">Risk Threshold</div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#F4F7FB]">
                {riskThreshold} / 100
              </div>
            </div>
            <input
              type="range"
              min={25}
              max={90}
              step={5}
              value={riskThreshold}
              onChange={(e) => onChangeThreshold(Number(e.target.value))}
              className="w-28 cursor-pointer accent-[#36E4B0]"
            />
          </div>
        </div>

        {!hasGroundTruth ? (
          <div className="rounded-xl border border-[#FFB454]/40 bg-[#FFB454]/10 p-5 text-sm text-[#F4F7FB]">
            <strong>Unlabeled Discovery Mode Active:</strong> Loaded dataset (
            {dataSourceLabel}) has no ground-truth{' '}
            <code className="text-xs">is_mule</code> /{' '}
            <code className="text-xs">isFraud</code> labels. Switch to the
            Synthetic Benchmark or upload a labeled CSV to inspect Precision and
            Recall.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <ModelTerminalCard
              title="VigilGraph Graph-AI Engine"
              subtitle="Temporal velocity + DFS cycles + 2-hop GNN + benign hub dampeners"
              metrics={snapshot.vigilMetrics}
              merchantFps={vigilHubFps}
              accent="emerald"
            />
            <ModelTerminalCard
              title="Naive Volume Baseline"
              subtitle="Static threshold: totalVolume > $6,000 || inDegree ≥ 5 || outDegree ≥ 5"
              metrics={snapshot.naiveBaselineMetrics}
              merchantFps={naiveHubFps}
              accent="warning"
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#263247] bg-[#0D1320] p-5 lg:col-span-5">
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#36E4B0]" />
              <h2 className="text-sm font-semibold text-[#F4F7FB]">
                Threshold Calibration Curve
              </h2>
            </div>
            <ThresholdCurveChart
              data={thresholdCurve}
              activeThreshold={riskThreshold}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
            {[
              {
                title: 'Graph Topology Detection',
                body: 'Bounded DFS (3–5 hops) and connected-components clustering expose coordinated multi-bank rings invisible to single-bank rules.',
                Icon: Network,
              },
              {
                title: 'Why Volume Rules Fail',
                body: 'Simple volume/degree caps flag MetroMart Retail Hub and TechCore Payroll Hub alongside true mules, disrupting real commerce.',
                Icon: AlertTriangle,
              },
              {
                title: 'Benign Hub Dampeners',
                body: 'Mature accounts (>180d) with MERCHANT_PAY or BATCH_SETTLEMENT cadence and >2h hold times receive negative offsets (-25 to -35).',
                Icon: ShieldCheck,
              },
              {
                title: 'Shared-Device Resolution',
                body: 'Cross-bank accounts sharing a deviceHash fingerprint trigger SHARED_DEVICE_ENTITY (+20) and 2-hop GNN contagion.',
                Icon: Cpu,
              },
              {
                title: 'Temporal Velocity Signals',
                body: 'Minimum incoming-to-outgoing hold time deltas (avgHoldTimeMins) separate <15m mule pass-throughs from scheduled settlements.',
                Icon: Clock,
              },
            ].map((item) => {
              const Icon = item.Icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-[#263247] bg-[#0D1320] p-4"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F7FB]">
                    <Icon className="h-3.5 w-3.5 text-[#48B9FF]" />
                    {item.title}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#91A0B5]">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
