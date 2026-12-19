# VigilGraph — Cross-Bank Mule Network Detection (`FIN06` | HACKDAY 2.0)

> **SYNTHETIC SIMULATION • DUMMY DATA ONLY**  
> All accounts, institutions (`ApexBank`, `CrestBank`, `NovaTrust`, `MeridianPay`), and transaction trails in this repository are 100% synthetic dummy data generated deterministically for demonstration purposes.

---

## The Problem

Traditional single-bank anti-money laundering (AML) rules rely on static volume or degree thresholds (e.g., `totalVolume > $6,000` or `degree >= 5`). This creates two costly failures:
1. **Cross-Bank Blindness:** Mule rings split structured deposits across multiple banks, hop funds through rapid relay chains, or wash money in closed loops—staying invisible to isolated single-bank checks.
2. **High False Positives on Legitimate Hubs:** High-volume retail merchants and corporate payroll accounts routinely trigger naive volume/degree alerts, freezing legitimate business operations.

**VigilGraph** solves both problems using cross-bank graph topology, temporal hold-time analysis, and explainable benign hub dampeners.

---

## Key Features

- **Cross-Bank Graph Analytics:** Extracts `inDegree`, `outDegree`, `passThroughRatio`, `avgHoldTimeMins`, `crossBankCount`, and runs **bounded DFS directed cycle detection (3–5 hops)** across 4 fictional banks (`ApexBank`, `CrestBank`, `NovaTrust`, `MeridianPay`).
- **Mule vs. Merchant Benign Dampeners:** Distinguishes rapid mule pass-throughs (`RAPID_PASS_THROUGH`, `SMURFING_FAN_IN`, `CIRCULAR_FLOW_CYCLE`, `CROSS_BANK_LAYERING`) from established retail/payroll hubs (`MERCHANT_SETTLEMENT_PROFILE`, `PAYROLL_DISTRIBUTION_CADENCE`, `HIGH_HOLD_RETENTION`).
- **Live Engine Comparison Switcher:** Toggle instantaneously between **VigilGraph AI Engine** and **Naive Volume Baseline** to see `MetroMart Retail Hub` and `TechCore Payroll Hub` falsely flagged under naive rules while cleared by VigilGraph.
- **Live Stress-Test Attack Simulator:** Inject new synthetic cross-bank mule rings (`+ Inject Mule Ring`) or legitimate merchant hubs (`+ Inject Merchant`) on the fly with sub-millisecond/millisecond re-scoring and camera auto-focus.
- **Dynamic Threshold Calibration Curve:** Pure-SVG Precision, Recall, and False Positive Rate curve across thresholds `25–90` synced to a live Risk Threshold slider.
- **Money-Flow Time Replay:** Scrub or replay transactions chronologically (`T+0m` → `T+360m`) with glowing recent-hop trails.
- **SAR Brief Compliance Export:** One-click Suspicious Activity Report modal with copyable summary and `.txt` / `.json` downloads.

---

## Verified Benchmark Metrics (Default Threshold = `60`)

Evaluated against the deterministic 50-account, 114-transaction synthetic network:

| Detector | Precision | Recall | F1 Score | False Positive Rate | Legit Merchant/Payroll FPs |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **VigilGraph AI Engine** | **90.0%** | **100.0%** | **94.7%** | **6.3%** | **0** |
| Naive Volume Baseline | 41.7% | 55.6% | 47.6% | 43.8% | 2 |

---

## Tech Stack & Architecture

- **Framework:** Next.js 16 (App Router) + TypeScript + Tailwind CSS
- **Graph Canvas & Layout:** `@xyflow/react` + `dagre`
- **Icons & Visualization:** `lucide-react` + pure-SVG calibration chart
- **Core Modules:**
  - `src/lib/types.ts` — Strict domain interfaces
  - `src/lib/syntheticData.ts` — Deterministic seeded network & live injection helpers
  - `src/lib/detectionEngine.ts` — Graph feature extraction, DFS cycle detection, explainable scoring & threshold sweep
  - `src/lib/graphLayout.ts` — `dagre` layout, focus dimming, and time-replay filtering
  - `src/components/VigilGraphWorkspace.tsx` — 3-pane Fraud Operations Command Center

---

## Local Setup & Deployment

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build
```

---

## Data Responsibility Statement

This project uses **100% synthetic dummy data** generated locally via a seeded PRNG (`generateSyntheticNetwork`). All bank names (`ApexBank`, `CrestBank`, `NovaTrust`, `MeridianPay`), account labels, and transaction records are completely fictional. No real customer data, bank systems, PII, or external credentials are used or stored.
