'use client';

import React from 'react';
import {
  AlertTriangle,
  FileText,
  FlaskConical,
  Network,
  PlayCircle,
  Sparkles,
  X,
} from 'lucide-react';

interface DemoTourModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTryNaiveMode: () => void;
}

const TOUR_STEPS = [
  {
    step: 1,
    title: 'Compare Naive vs. VigilGraph',
    description:
      'Click "Naive Volume Baseline" in the top bar to see MetroMart Retail Hub and TechCore Payroll Hub falsely flagged, then switch back to "VigilGraph AI Engine" to see benign dampeners clear them.',
    icon: AlertTriangle,
    accent: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
  },
  {
    step: 2,
    title: 'Inspect Cross-Bank Rings',
    description:
      'Click any Detected Cluster in the left sidebar to isolate the ring and inspect explainable Reason Codes + Graph Telemetry in the right panel.',
    icon: Network,
    accent: 'text-rose-300 border-rose-500/30 bg-rose-500/10',
  },
  {
    step: 3,
    title: 'Live Stress-Test & Calibration',
    description:
      'Click + Inject Mule Ring or + Inject Merchant and drag the Risk Threshold slider to watch the live Precision/Recall/FPR curve update in milliseconds.',
    icon: FlaskConical,
    accent: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
  },
  {
    step: 4,
    title: 'Replay & Export SAR',
    description:
      'Hit ▶ Replay on the bottom timeline bar to trace cross-bank hops over time, then click Export SAR Brief for a compliance-ready report.',
    icon: FileText,
    accent: 'text-sky-300 border-sky-500/30 bg-sky-500/10',
  },
];

export function DemoTourModal({
  isOpen,
  onClose,
  onTryNaiveMode,
}: DemoTourModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/15">
              <Sparkles className="h-4 w-4 text-sky-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                45-Second Judge Quick-Tour
              </h2>
              <p className="text-[11px] text-slate-400">
                HACKDAY 2.0 • Challenge FIN06: Cross-Bank Mule Network Detection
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

        {/* 4-Step Walkthrough */}
        <div className="space-y-3 p-5">
          {TOUR_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${item.accent}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-slate-400">
                      STEP {item.step}
                    </span>
                    <h3 className="text-xs font-semibold text-white">
                      {item.title}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/60 px-5 py-3.5">
          <span className="text-[11px] text-slate-400">
            100% synthetic dummy data • 4 fictional banks
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onTryNaiveMode();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/20 px-3.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              Try Naive Comparison Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
