'use client';

import React from 'react';
import { ThresholdCurvePoint } from '@/lib/detectionEngine';

interface ThresholdCurveChartProps {
  data: ThresholdCurvePoint[];
  activeThreshold: number;
}

const WIDTH = 320;
const HEIGHT = 158;
const PAD_LEFT = 34;
const PAD_RIGHT = 12;
const PAD_TOP = 14;
const PAD_BOTTOM = 24;
const MIN_T = 25;
const MAX_T = 90;

function xForThreshold(t: number): number {
  const ratio = (t - MIN_T) / (MAX_T - MIN_T);
  return PAD_LEFT + ratio * (WIDTH - PAD_LEFT - PAD_RIGHT);
}

function yForRatio(v: number): number {
  const clamped = Math.max(0, Math.min(1, v));
  return PAD_TOP + (1 - clamped) * (HEIGHT - PAD_TOP - PAD_BOTTOM);
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function interpolateMetric(
  data: ThresholdCurvePoint[],
  threshold: number,
  key: 'precision' | 'recall' | 'falsePositiveRate'
): number {
  if (data.length === 0) return 0;
  if (threshold <= data[0].threshold) return data[0][key];
  if (threshold >= data[data.length - 1].threshold) {
    return data[data.length - 1][key];
  }

  for (let i = 0; i < data.length - 1; i++) {
    const a = data[i];
    const b = data[i + 1];
    if (threshold >= a.threshold && threshold <= b.threshold) {
      const span = b.threshold - a.threshold || 1;
      const frac = (threshold - a.threshold) / span;
      return a[key] + frac * (b[key] - a[key]);
    }
  }
  return data[0][key];
}

export function ThresholdCurveChart({
  data,
  activeThreshold,
}: ThresholdCurveChartProps) {
  const precisionPts = data.map((d) => ({
    x: xForThreshold(d.threshold),
    y: yForRatio(d.precision),
  }));
  const recallPts = data.map((d) => ({
    x: xForThreshold(d.threshold),
    y: yForRatio(d.recall),
  }));
  const fprPts = data.map((d) => ({
    x: xForThreshold(d.threshold),
    y: yForRatio(d.falsePositiveRate),
  }));

  const activeX = xForThreshold(activeThreshold);
  const activePrecY = yForRatio(
    interpolateMetric(data, activeThreshold, 'precision')
  );
  const activeRecY = yForRatio(
    interpolateMetric(data, activeThreshold, 'recall')
  );
  const activeFprY = yForRatio(
    interpolateMetric(data, activeThreshold, 'falsePositiveRate')
  );

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-200">
          Threshold Calibration Curve
        </span>
        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
          T = {activeThreshold}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Precision, Recall, and False Positive Rate across risk thresholds"
      >
        <defs>
          <filter id="vg-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Horizontal gridlines & Y-axis labels */}
        {[0, 0.5, 1].map((tick) => {
          const y = yForRatio(tick);
          return (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={WIDTH - PAD_RIGHT}
                y2={y}
                stroke="#1e293b"
                strokeWidth="1"
              />
              <text
                x={PAD_LEFT - 5}
                y={y + 3}
                textAnchor="end"
                fill="#64748b"
                fontSize="9"
                fontFamily="monospace"
              >
                {Math.round(tick * 100)}%
              </text>
            </g>
          );
        })}

        {/* X-axis threshold ticks */}
        {[25, 45, 60, 75, 90].map((t) => {
          const x = xForThreshold(t);
          return (
            <text
              key={t}
              x={x}
              y={HEIGHT - 6}
              textAnchor="middle"
              fill={t === activeThreshold ? '#38bdf8' : '#64748b'}
              fontSize="9"
              fontWeight={t === activeThreshold ? 700 : 400}
              fontFamily="monospace"
            >
              {t}
            </text>
          );
        })}

        {/* Curves */}
        <path
          d={buildSmoothPath(fprPts)}
          fill="none"
          stroke="#f43f5e"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d={buildSmoothPath(recallPts)}
          fill="none"
          stroke="#06b6d4"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d={buildSmoothPath(precisionPts)}
          fill="none"
          stroke="#10b981"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Active Threshold Vertical Dashed Marker */}
        <line
          x1={activeX}
          y1={PAD_TOP}
          x2={activeX}
          y2={HEIGHT - PAD_BOTTOM}
          stroke="#38bdf8"
          strokeWidth="1.25"
          strokeDasharray="3 3"
        />

        {/* Glowing Dots at Active Threshold */}
        <circle
          cx={activeX}
          cy={activeFprY}
          r="3.5"
          fill="#f43f5e"
          stroke="#020617"
          strokeWidth="1.2"
          filter="url(#vg-glow)"
        />
        <circle
          cx={activeX}
          cy={activeRecY}
          r="3.5"
          fill="#06b6d4"
          stroke="#020617"
          strokeWidth="1.2"
          filter="url(#vg-glow)"
        />
        <circle
          cx={activeX}
          cy={activePrecY}
          r="3.5"
          fill="#10b981"
          stroke="#020617"
          strokeWidth="1.2"
          filter="url(#vg-glow)"
        />
      </svg>

      {/* Legend */}
      <div className="mt-1.5 flex items-center justify-center gap-4 text-[10px] text-slate-300">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Precision
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-cyan-500" />
          Recall
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-rose-500" />
          FPR
        </span>
      </div>
    </div>
  );
}
