'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileText, X } from 'lucide-react';
import { buildAccountExplanation } from '@/lib/investigationHelpers';
import { AccountNode, AnalysisSnapshot } from '@/lib/types';

interface AuditExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  snapshot: AnalysisSnapshot;
  riskThreshold: number;
  latencyMs: number;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

export function AuditExportModal({
  isOpen,
  onClose,
  snapshot,
  riskThreshold,
  latencyMs,
}: AuditExportModalProps) {
  const [copied, setCopied] = useState(false);
  const [generatedAt, setGeneratedAt] = useState('');

  useEffect(() => {
    if (isOpen) {
      setGeneratedAt(new Date().toISOString());
    }
  }, [isOpen]);

  const investigationId = useMemo(
    () =>
      `INV-FIN06-${snapshot.nodes.length}${snapshot.edges.length}-T${riskThreshold}`,
    [snapshot.nodes.length, snapshot.edges.length, riskThreshold]
  );

  const reportData = useMemo(() => {
    const accountMap = new Map<string, AccountNode>(
      snapshot.nodes.map((n) => [n.id, n])
    );

    const legitHubFps = snapshot.nodes.filter((n) => {
      if (n.role !== 'merchant_hub' && n.role !== 'payroll_hub') return false;
      return snapshot.riskResults[n.id]?.isFlagged;
    }).length;

    const naiveHubFps = snapshot.nodes.filter((n) => {
      if (n.role !== 'merchant_hub' && n.role !== 'payroll_hub') return false;
      return snapshot.riskResults[n.id]?.naiveVolumeFlagged;
    }).length;

    const flaggedAccounts = snapshot.nodes
      .filter((n) => snapshot.riskResults[n.id]?.isFlagged)
      .map((n) => {
        const r = snapshot.riskResults[n.id];
        const expl = buildAccountExplanation(n, r);
        const relatedIds = new Set<string>();
        for (const e of snapshot.edges) {
          if (e.source === n.id) relatedIds.add(e.target);
          if (e.target === n.id) relatedIds.add(e.source);
        }
        return {
          id: n.id,
          label: n.label,
          bank: n.bank,
          role: n.role,
          deviceHash: n.deviceHash ?? null,
          ipSubnet: n.ipSubnet ?? null,
          riskScore: r.riskScore,
          riskLevel: r.riskLevel,
          aiExplanation: expl.summary,
          observedEvidence: expl.observedEvidence,
          relatedAccounts: Array.from(relatedIds).slice(0, 8),
          metrics: r.metrics,
          reasonCodes: r.reasonCodes.map((rc) => ({
            code: rc.code,
            impact: rc.impact,
            explanation: rc.explanation,
          })),
        };
      })
      .sort((a, b) => b.riskScore - a.riskScore);

    const clusters = snapshot.clusters.map((c) => {
      const codeCounts = new Map<string, number>();
      for (const nid of c.nodeIds) {
        const r = snapshot.riskResults[nid];
        for (const rc of r?.reasonCodes ?? []) {
          if (rc.type === 'risk') {
            codeCounts.set(rc.code, (codeCounts.get(rc.code) ?? 0) + 1);
          }
        }
      }
      const topReasonCodes = Array.from(codeCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([code]) => code);

      return {
        id: c.id,
        name: c.name,
        patternType: c.patternType,
        banksCrossed: c.banksInvolved,
        illicitVolume: c.totalVolume,
        avgRiskScore: c.avgRiskScore,
        accounts: c.nodeIds.map((nid) => ({
          id: nid,
          label: accountMap.get(nid)?.label ?? nid,
          bank: accountMap.get(nid)?.bank ?? 'Unknown',
        })),
        topReasonCodes,
        summary: c.summary,
      };
    });

    return {
      disclaimer:
        'SYNTHETIC DEMONSTRATION REPORT — DUMMY DATA ONLY (NOT AN OFFICIALLY FILED REGULATORY SAR)',
      investigationId,
      generatedAt: generatedAt || '2026-12-20T08:00:00.000Z',
      executiveSummary: {
        activeThreshold: riskThreshold,
        engineLatencyMs: Number(latencyMs.toFixed(2)),
        totalAccounts: snapshot.nodes.length,
        totalTransactions: snapshot.edges.length,
        suspiciousVolumeTotal: clusters.reduce((s, c) => s + c.illicitVolume, 0),
        vigilGraph: {
          ...snapshot.vigilMetrics,
          legitMerchantPayrollFPs: legitHubFps,
        },
        naiveBaseline: {
          ...snapshot.naiveBaselineMetrics,
          legitMerchantPayrollFPs: naiveHubFps,
        },
      },
      detectedClusters: clusters,
      highRiskAccounts: flaggedAccounts,
    };
  }, [snapshot, riskThreshold, latencyMs, generatedAt, investigationId]);

  const textReport = useMemo(() => {
    const es = reportData.executiveSummary;
    const lines: string[] = [
      '========================================================================',
      reportData.disclaimer,
      '========================================================================',
      `Investigation ID : ${reportData.investigationId}`,
      `Generated At     : ${reportData.generatedAt}`,
      `Active Threshold : ${es.activeThreshold}/100 | Engine Latency: ${es.engineLatencyMs} ms`,
      `Network Scope    : ${es.totalAccounts} accounts | ${es.totalTransactions} txs | Suspicious Vol: $${es.suspiciousVolumeTotal.toLocaleString()}`,
      '',
      '--- EXECUTIVE SUMMARY (VIGILGRAPH AI VS. NAIVE BASELINE) ---',
      `VigilGraph AI  : Precision ${pct(es.vigilGraph.precision)} | Recall ${pct(es.vigilGraph.recall)} | F1 ${pct(es.vigilGraph.f1Score)} | FPR ${pct(es.vigilGraph.falsePositiveRate)} | Legit Hub FPs: ${es.vigilGraph.legitMerchantPayrollFPs}`,
      `Naive Baseline : Precision ${pct(es.naiveBaseline.precision)} | Recall ${pct(es.naiveBaseline.recall)} | F1 ${pct(es.naiveBaseline.f1Score)} | FPR ${pct(es.naiveBaseline.falsePositiveRate)} | Legit Hub FPs: ${es.naiveBaseline.legitMerchantPayrollFPs}`,
      '',
      `--- DETECTED BEHAVIORAL PATTERNS & CLUSTERS (${reportData.detectedClusters.length}) ---`,
    ];

    reportData.detectedClusters.forEach((c, idx) => {
      lines.push(
        `${idx + 1}. ${c.name} [${c.patternType}]`,
        `   Banks Crossed : ${c.banksCrossed.join(', ')}`,
        `   Illicit Volume: $${c.illicitVolume.toLocaleString()} | Avg Risk: ${c.avgRiskScore}/100`,
        `   Reason Codes  : ${c.topReasonCodes.join(', ') || 'N/A'}`,
        `   Accounts (${c.accounts.length}) : ${c.accounts.map((a) => `${a.label} (${a.bank})`).join('; ')}`,
        `   Summary       : ${c.summary}`,
        ''
      );
    });

    lines.push(
      `--- HIGH-RISK ACCOUNT EVIDENCE & AI EXPLANATIONS (${reportData.highRiskAccounts.length}) ---`
    );
    reportData.highRiskAccounts.forEach((a) => {
      const codes = a.reasonCodes
        .map((r) => `${r.code}(${r.impact > 0 ? `+${r.impact}` : r.impact})`)
        .join(', ');
      lines.push(
        `- ${a.label} [${a.id} | ${a.bank}] | Score: ${a.riskScore}/100 (${a.riskLevel})`,
        `  AI Explanation : ${a.aiExplanation}`,
        `  Evidence       : ${a.observedEvidence.join(' ')}`,
        `  Related Accts  : ${a.relatedAccounts.join(', ') || 'None'}`,
        `  Signals        : ${codes}`,
        ''
      );
    });

    return lines.join('\n');
  }, [reportData]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textReport);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl">
        {/* Disclaimer Banner */}
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-center text-[11px] font-semibold tracking-wider text-amber-300">
          {reportData.disclaimer}
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <FileText className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Investigation &amp; SAR Brief ({investigationId})
              </h2>
              <p className="text-[11px] text-zinc-400">
                Synthetic Demonstration Report • Threshold {riskThreshold}/100
                • {latencyMs.toFixed(1)} ms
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

        {/* Preview Body */}
        <div className="flex-1 overflow-y-auto p-5">
          <pre className="whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-[11px] leading-relaxed text-zinc-200">
            {textReport}
          </pre>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-zinc-800 bg-zinc-950/60 px-5 py-3">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-zinc-300" />
                Copy Summary
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                textReport,
                `${investigationId.toLowerCase()}.txt`,
                'text/plain;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            Download .TXT
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                JSON.stringify(reportData, null, 2),
                `${investigationId.toLowerCase()}.json`,
                'application/json;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
          >
            <Download className="h-3.5 w-3.5" />
            Download .JSON
          </button>
        </div>
      </div>
    </div>
  );
}
