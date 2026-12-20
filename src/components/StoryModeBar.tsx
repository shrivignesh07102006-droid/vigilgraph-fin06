'use client';

import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { PatternStory } from '@/lib/investigationHelpers';

interface StoryModeBarProps {
  stories: PatternStory[];
  activePatternId: PatternStory['id'];
  stepIndex: number;
  onSelectPattern: (id: PatternStory['id']) => void;
  onChangeStep: (index: number) => void;
  onReplayPattern: () => void;
  onClose: () => void;
}

export function StoryModeBar({
  stories,
  activePatternId,
  stepIndex,
  onSelectPattern,
  onChangeStep,
  onReplayPattern,
  onClose,
}: StoryModeBarProps) {
  const activeStory =
    stories.find((s) => s.id === activePatternId) ?? stories[0];
  if (!activeStory) return null;

  const clampedIdx = Math.max(
    0,
    Math.min(stepIndex, activeStory.steps.length - 1)
  );
  const currentStep = activeStory.steps[clampedIdx];
  const progressPct = ((clampedIdx + 1) / activeStory.steps.length) * 100;

  return (
    <div className="animate-vg-fade-up absolute top-14 left-1/2 z-20 w-[min(94%,660px)] -translate-x-1/2 rounded-2xl border border-[#263247] bg-[#0D1320]/95 p-4 shadow-2xl backdrop-blur-xl">
      {/* Top Row: Title + Pattern Tabs + Close */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#263247] pb-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#36E4B0]" />
          <span className="text-xs font-semibold text-[#F4F7FB]">
            Guided Money-Flow Story
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {stories.map((story) => (
            <button
              key={story.id}
              type="button"
              onClick={() => onSelectPattern(story.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                story.id === activeStory.id
                  ? 'bg-[#36E4B0]/15 text-[#36E4B0]'
                  : 'text-[#91A0B5] hover:bg-[#141C2B] hover:text-[#F4F7FB]'
              }`}
            >
              {story.name}
            </button>
          ))}
          <button
            type="button"
            onClick={onClose}
            className="ml-1 rounded-md p-1 text-[#91A0B5] hover:bg-[#141C2B] hover:text-[#F4F7FB]"
            title="Exit Story Mode"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Visual Step Progress Timeline */}
      <div className="mt-3 flex items-center gap-2">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#141C2B]">
          <div
            className="h-full rounded-full bg-[#36E4B0] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="font-mono text-[10px] tabular-nums text-[#91A0B5]">
          0{currentStep.stepNumber} / 0{activeStory.steps.length}
        </span>
      </div>

      {/* Step Content */}
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#F4F7FB]">
            <span className="mr-2 font-mono text-[#36E4B0]">
              0{currentStep.stepNumber} —
            </span>
            {currentStep.title}
          </h3>
          <span className="shrink-0 rounded-full border border-[#48B9FF]/40 bg-[#141C2B] px-2.5 py-0.5 font-mono text-[10px] text-[#48B9FF]">
            {currentStep.directionLabel}
          </span>
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-[#91A0B5]">
          {currentStep.description}
        </p>
      </div>

      {/* Navigation Footer */}
      <div className="mt-3.5 flex items-center justify-between border-t border-[#263247] pt-2.5">
        <button
          type="button"
          onClick={onReplayPattern}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#263247] bg-[#141C2B] px-3 py-1.5 text-[11px] font-medium text-[#F4F7FB] transition hover:border-[#36E4B0]/50"
        >
          <Play className="h-3 w-3 text-[#36E4B0]" />
          Replay Flow
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={clampedIdx === 0}
            onClick={() => onChangeStep(clampedIdx - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#263247] bg-[#141C2B] px-3 py-1.5 text-[11px] font-medium text-[#F4F7FB] transition hover:bg-[#1C273B] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={clampedIdx >= activeStory.steps.length - 1}
            onClick={() => onChangeStep(clampedIdx + 1)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#36E4B0] px-3.5 py-1.5 text-[11px] font-semibold text-[#080B12] transition hover:brightness-110 disabled:opacity-40"
          >
            Next Step
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
