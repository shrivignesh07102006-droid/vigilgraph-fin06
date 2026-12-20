import {
  AccountNode,
  AccountRole,
  BankId,
  TransactionChannel,
  TransactionEdge,
} from './types';

export interface ParsedPreviewRow {
  source: string;
  target: string;
  amount: number;
  minutesFromStart: number;
  sourceBank: BankId;
  targetBank: BankId;
  channel: TransactionChannel;
  isMuleLabel?: boolean;
}

export interface ImportedDatasetResult {
  nodes: AccountNode[];
  edges: TransactionEdge[];
  hasGroundTruthLabels: boolean;
  detectedFormat: string;
  rowCount: number;
  skippedRowCount: number;
  rowErrors: string[];
  warnings: string[];
  previewRows: ParsedPreviewRow[];
}

const FICTIONAL_BANKS: BankId[] = [
  'ApexBank',
  'CrestBank',
  'NovaTrust',
  'MeridianPay',
];

function deterministicBank(accountId: string): BankId {
  let hash = 0;
  for (let i = 0; i < accountId.length; i++) {
    hash = (hash * 31 + accountId.charCodeAt(i)) >>> 0;
  }
  return FICTIONAL_BANKS[hash % FICTIONAL_BANKS.length];
}

function normalizeBank(raw: unknown, fallbackId: string): BankId {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().toLowerCase();
    const match = FICTIONAL_BANKS.find((b) => b.toLowerCase() === cleaned);
    if (match) return match;
    if (cleaned.includes('apex')) return 'ApexBank';
    if (cleaned.includes('crest')) return 'CrestBank';
    if (cleaned.includes('nova')) return 'NovaTrust';
    if (cleaned.includes('meridian')) return 'MeridianPay';
  }
  return deterministicBank(fallbackId);
}

function normalizeChannel(
  rawType: unknown,
  targetId: string
): TransactionChannel {
  if (typeof rawType === 'string') {
    const u = rawType.trim().toUpperCase();
    if (u === 'MERCHANT_PAY' || u === 'PAYMENT' || u === 'POS' || u === 'RETAIL') {
      return 'MERCHANT_PAY';
    }
    if (
      u === 'BATCH_SETTLEMENT' ||
      u === 'BATCH' ||
      u === 'PAYROLL' ||
      u === 'ACH_BATCH'
    ) {
      return 'BATCH_SETTLEMENT';
    }
    if (
      u === 'INSTANT_TRANSFER' ||
      u === 'TRANSFER' ||
      u === 'CASH_OUT' ||
      u === 'WIRE'
    ) {
      return 'INSTANT_TRANSFER';
    }
  }
  // PaySim convention: merchant destinations start with 'M' followed by digits/underscore
  if (/^M[0-9_]/i.test(targetId)) {
    return 'MERCHANT_PAY';
  }
  return 'INSTANT_TRANSFER';
}

function parseBooleanLabel(raw: unknown): boolean | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  const s = String(raw).trim().toLowerCase();
  if (['1', 'true', 'yes', 'mule', 'fraud', 'y'].includes(s)) return true;
  if (['0', 'false', 'no', 'legit', 'normal', 'n'].includes(s)) return false;
  return undefined;
}

/**
 * Pure-TypeScript RFC-4180 style CSV parser supporting quoted fields & escaped quotes.
 */
function parseCsvRows(content: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        lines.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      lines.push(currentRow);
    }
  }

  if (lines.length < 2) {
    return { headers: lines[0] ?? [], rows: [] };
  }

  const headers = lines[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < lines.length; r++) {
    const rowArr = lines[r];
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = rowArr[idx] ?? '';
    });
    rows.push(obj);
  }

  return { headers, rows };
}

function pickField(
  record: Record<string, unknown>,
  candidates: string[]
): unknown {
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(record)) {
    lowerMap.set(k.trim().toLowerCase(), v);
  }
  for (const c of candidates) {
    if (lowerMap.has(c)) {
      const val = lowerMap.get(c);
      if (val !== undefined && val !== null && val !== '') return val;
    }
  }
  return undefined;
}

/**
 * Parses an uploaded CSV or JSON transaction ledger into VigilGraph nodes & edges
 * with automatic schema detection (VigilGraph CSV, PaySim/AMLSim CSV, or JSON).
 */
export function parseUploadedDataset(
  fileContent: string,
  fileName: string
): ImportedDatasetResult {
  const warnings: string[] = [];
  const trimmed = fileContent.trim();
  const isJson =
    fileName.toLowerCase().endsWith('.json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  let rawRecords: Record<string, unknown>[] = [];
  let explicitNodes: AccountNode[] = [];
  let detectedFormat = 'VigilGraph CSV';

  if (isJson) {
    detectedFormat = 'JSON Graph';
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        rawRecords = parsed as Record<string, unknown>[];
      } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.nodes)) {
          explicitNodes = parsed.nodes as AccountNode[];
        }
        if (Array.isArray(parsed.edges)) {
          rawRecords = parsed.edges as Record<string, unknown>[];
        } else if (Array.isArray(parsed.transactions)) {
          rawRecords = parsed.transactions as Record<string, unknown>[];
        } else {
          warnings.push('JSON object must contain "edges" or "transactions" array.');
        }
      }
    } catch {
      warnings.push('Invalid JSON syntax. Please check the uploaded file.');
    }
  } else {
    const { headers, rows } = parseCsvRows(trimmed);
    rawRecords = rows;
    const lowerHeaders = new Set(headers.map((h) => h.toLowerCase()));
    if (
      lowerHeaders.has('nameorig') ||
      lowerHeaders.has('namedest') ||
      lowerHeaders.has('isfraud') ||
      lowerHeaders.has('is_laundering')
    ) {
      detectedFormat = 'PaySim / AMLSim Compatible';
    } else {
      detectedFormat = 'VigilGraph CSV';
    }
  }

  if (rawRecords.length === 0) {
    if (warnings.length === 0) {
      warnings.push('No transaction rows were found in the uploaded file.');
    }
    return {
      nodes: explicitNodes,
      edges: [],
      hasGroundTruthLabels: false,
      detectedFormat,
      rowCount: 0,
      skippedRowCount: 0,
      rowErrors: [],
      warnings,
      previewRows: [],
    };
  }

  const baseMs = Date.parse('2026-12-20T08:00:00.000Z');

  interface NormalizedTx {
    source: string;
    target: string;
    amount: number;
    minutesFromStart: number;
    sourceBank: BankId;
    targetBank: BankId;
    channel: TransactionChannel;
    accountAgeDays?: number;
    deviceHash?: string;
    isMuleLabel?: boolean;
  }

  const normalizedTxs: NormalizedTx[] = [];
  let minParsedTimestampMs: number | null = null;
  const rawTimestamps: Array<number | null> = [];

  for (const rec of rawRecords) {
    const tsRaw = pickField(rec, ['timestamp', 'date', 'created_at']);
    if (typeof tsRaw === 'string' && Number.isNaN(Number(tsRaw))) {
      const ms = Date.parse(tsRaw);
      if (!Number.isNaN(ms)) {
        rawTimestamps.push(ms);
        if (minParsedTimestampMs === null || ms < minParsedTimestampMs) {
          minParsedTimestampMs = ms;
        }
        continue;
      }
    }
    rawTimestamps.push(null);
  }

  let hasGroundTruthLabels = false;
  let skippedRowCount = 0;
  const rowErrors: string[] = [];

  rawRecords.forEach((rec, idx) => {
    const srcRaw = pickField(rec, [
      'source',
      'source_id',
      'src',
      'from',
      'nameorig',
      'sender',
      'sender_id',
      'account_from',
    ]);
    const dstRaw = pickField(rec, [
      'target',
      'target_id',
      'dst',
      'to',
      'namedest',
      'receiver',
      'receiver_id',
      'account_to',
    ]);
    const amtRaw = pickField(rec, ['amount', 'amt', 'value', 'tx_amount']);

    if (!srcRaw || !dstRaw || amtRaw === undefined) {
      skippedRowCount++;
      if (rowErrors.length < 8) {
        rowErrors.push(
          `Row ${idx + 1}: Missing required source, target, or amount field.`
        );
      }
      return;
    }

    const source = String(srcRaw).trim();
    const target = String(dstRaw).trim();
    const amount = Math.round(Number(amtRaw) * 100) / 100;
    if (!source || !target || Number.isNaN(amount) || amount <= 0) {
      skippedRowCount++;
      if (rowErrors.length < 8) {
        rowErrors.push(
          `Row ${idx + 1}: Invalid amount (${String(amtRaw)}) or empty account ID.`
        );
      }
      return;
    }

    let minutesFromStart = idx * 5;
    const minRaw = pickField(rec, [
      'minutes',
      'minutesfromstart',
      'minutes_from_start',
      'time_offset',
      'step',
    ]);
    if (minRaw !== undefined && !Number.isNaN(Number(minRaw))) {
      minutesFromStart = Math.max(0, Number(minRaw));
    } else if (rawTimestamps[idx] !== null && minParsedTimestampMs !== null) {
      minutesFromStart =
        Math.round(((rawTimestamps[idx]! - minParsedTimestampMs) / 60_000) * 10) /
        10;
    }

    const srcBankRaw = pickField(rec, [
      'source_bank',
      'src_bank',
      'from_bank',
      'orig_bank',
      'bank_from',
    ]);
    const dstBankRaw = pickField(rec, [
      'target_bank',
      'dst_bank',
      'to_bank',
      'dest_bank',
      'bank_to',
    ]);

    const sourceBank = normalizeBank(srcBankRaw, source);
    const targetBank = normalizeBank(dstBankRaw, target);

    const typeRaw = pickField(rec, ['channel', 'tx_type', 'type']);
    const channel = normalizeChannel(typeRaw, target);

    const ageRaw = pickField(rec, [
      'account_age_days',
      'age_days',
      'account_age',
      'age',
    ]);
    const accountAgeDays =
      ageRaw !== undefined && !Number.isNaN(Number(ageRaw))
        ? Math.max(1, Math.round(Number(ageRaw)))
        : undefined;

    const devRaw = pickField(rec, ['device_hash', 'device_id', 'device']);
    const deviceHash =
      typeof devRaw === 'string' && devRaw.trim().length > 0
        ? devRaw.trim()
        : undefined;

    const labelRaw = pickField(rec, [
      'is_mule',
      'ismule',
      'isfraud',
      'is_fraud',
      'is_laundering',
      'fraud',
      'label',
    ]);
    const isMuleLabel = parseBooleanLabel(labelRaw);
    if (isMuleLabel !== undefined) {
      hasGroundTruthLabels = true;
    }

    normalizedTxs.push({
      source,
      target,
      amount,
      minutesFromStart,
      sourceBank,
      targetBank,
      channel,
      accountAgeDays,
      deviceHash,
      isMuleLabel,
    });
  });

  if (normalizedTxs.length === 0) {
    warnings.push(
      'Could not parse valid transactions. Expected columns like source/target/amount or PaySim nameOrig/nameDest/amount.'
    );
  }

  // Build edges
  const edges: TransactionEdge[] = normalizedTxs.map((tx, idx) => ({
    id: `up-tx-${String(idx + 1).padStart(4, '0')}`,
    source: tx.source,
    target: tx.target,
    amount: tx.amount,
    minutesFromStart: tx.minutesFromStart,
    timestamp: new Date(
      baseMs + Math.round(tx.minutesFromStart * 60_000)
    ).toISOString(),
    channel: tx.channel,
  }));

  // Infer nodes purely from transactions (or merge explicitNodes if provided)
  const explicitMap = new Map<string, AccountNode>(
    explicitNodes.map((n) => [n.id, n])
  );

  interface NodeAccumulator {
    id: string;
    bank: BankId;
    merchantInCount: number;
    batchInCount: number;
    batchOutCount: number;
    explicitAge?: number;
    deviceHash?: string;
    markedMule: boolean;
  }

  const accMap = new Map<string, NodeAccumulator>();
  const ensureAcc = (id: string, bank: BankId): NodeAccumulator => {
    let existing = accMap.get(id);
    if (!existing) {
      existing = {
        id,
        bank,
        merchantInCount: 0,
        batchInCount: 0,
        batchOutCount: 0,
        markedMule: false,
      };
      accMap.set(id, existing);
    }
    return existing;
  };

  for (const tx of normalizedTxs) {
    const src = ensureAcc(tx.source, tx.sourceBank);
    const dst = ensureAcc(tx.target, tx.targetBank);

    if (tx.accountAgeDays !== undefined && src.explicitAge === undefined) {
      src.explicitAge = tx.accountAgeDays;
    }
    if (tx.deviceHash && !src.deviceHash) {
      src.deviceHash = tx.deviceHash;
    }
    if (tx.channel === 'MERCHANT_PAY') {
      dst.merchantInCount++;
    }
    if (tx.channel === 'BATCH_SETTLEMENT') {
      dst.batchInCount++;
      src.batchOutCount++;
    }
    if (tx.isMuleLabel) {
      src.markedMule = true;
      dst.markedMule = true;
    }
  }

  const nodes: AccountNode[] = Array.from(accMap.values()).map((acc) => {
    const explicit = explicitMap.get(acc.id);
    if (explicit) return explicit;

    let role: AccountRole = 'normal';
    let inferredAge = acc.explicitAge ?? 240;

    if (acc.merchantInCount >= 5) {
      role = 'merchant_hub';
      inferredAge = Math.max(inferredAge, 320);
    } else if (acc.batchInCount >= 1 && acc.batchOutCount >= 5) {
      role = 'payroll_hub';
      inferredAge = Math.max(inferredAge, 480);
    }

    return {
      id: acc.id,
      label: acc.id,
      bank: acc.bank,
      role,
      isGroundTruthMule: acc.markedMule,
      groundTruthPattern: acc.markedMule ? 'rapid_layering' : 'none',
      accountAgeDays: inferredAge,
      avgBalance: role === 'normal' ? 2400 : 45000,
      deviceHash: acc.deviceHash,
    };
  });

  const previewRows: ParsedPreviewRow[] = normalizedTxs
    .slice(0, 6)
    .map((tx) => ({
      source: tx.source,
      target: tx.target,
      amount: tx.amount,
      minutesFromStart: tx.minutesFromStart,
      sourceBank: tx.sourceBank,
      targetBank: tx.targetBank,
      channel: tx.channel,
      isMuleLabel: tx.isMuleLabel,
    }));

  if (skippedRowCount > 0) {
    warnings.push(
      `${skippedRowCount} row(s) failed validation and were excluded from the graph.`
    );
  }

  return {
    nodes,
    edges,
    hasGroundTruthLabels,
    detectedFormat,
    rowCount: normalizedTxs.length,
    skippedRowCount,
    rowErrors,
    warnings,
    previewRows,
  };
}

/**
 * Generates downloadable sample CSV datasets so judges can test unseen data ingestion in 5 seconds.
 */
export function generateSampleUploadCSV(
  variant: 'unseen_mule_ring' | 'paysim_style'
): string {
  if (variant === 'paysim_style') {
    const rows = [
      'step,type,amount,nameOrig,nameDest,isFraud',
      // Unseen 4-node cycle in PaySim format
      '10,TRANSFER,8400,C_CYCLE_A,C_CYCLE_B,1',
      '18,TRANSFER,8250,C_CYCLE_B,C_CYCLE_C,1',
      '25,TRANSFER,8100,C_CYCLE_C,C_CYCLE_D,1',
      '33,TRANSFER,7980,C_CYCLE_D,C_CYCLE_A,1',
      // Unseen 4-hop rapid layering chain
      '45,TRANSFER,12500,C_HOP_1,C_HOP_2,1',
      '52,TRANSFER,12200,C_HOP_2,C_HOP_3,1',
      '58,CASH_OUT,11950,C_HOP_3,C_HOP_4,1',
      // Legitimate PaySim Merchant (M-prefixed destination, high fan-in, delayed batch settlement)
      '5,PAYMENT,45.50,C_BUYER_01,M_FRESH_GROCERY,0',
      '14,PAYMENT,112.00,C_BUYER_02,M_FRESH_GROCERY,0',
      '27,PAYMENT,78.25,C_BUYER_03,M_FRESH_GROCERY,0',
      '39,PAYMENT,210.00,C_BUYER_04,M_FRESH_GROCERY,0',
      '51,PAYMENT,64.80,C_BUYER_05,M_FRESH_GROCERY,0',
      '66,PAYMENT,149.90,C_BUYER_06,M_FRESH_GROCERY,0',
      '78,PAYMENT,89.00,C_BUYER_07,M_FRESH_GROCERY,0',
      '280,BATCH_SETTLEMENT,690.00,M_FRESH_GROCERY,C_GROCERY_VAULT,0',
      // Normal background P2P
      '20,TRANSFER,140,C_BUYER_01,C_BUYER_02,0',
      '95,TRANSFER,220,C_BUYER_03,C_BUYER_05,0',
    ];
    return rows.join('\n');
  }

  // 'unseen_mule_ring' — VigilGraph CSV format
  const rows = [
    'source,target,amount,minutes,source_bank,target_bank,channel,account_age_days,is_mule',
    // Unseen Smurfing Ring across 4 banks
    'UNSEEN_SMURF_1,UNSEEN_HUB_NT,910,12,ApexBank,NovaTrust,INSTANT_TRANSFER,9,1',
    'UNSEEN_SMURF_2,UNSEEN_HUB_NT,945,15,CrestBank,NovaTrust,INSTANT_TRANSFER,11,1',
    'UNSEEN_SMURF_3,UNSEEN_HUB_NT,890,19,ApexBank,NovaTrust,INSTANT_TRANSFER,7,1',
    'UNSEEN_SMURF_4,UNSEEN_HUB_NT,925,22,CrestBank,NovaTrust,INSTANT_TRANSFER,14,1',
    'UNSEEN_SMURF_5,UNSEEN_HUB_NT,960,25,ApexBank,NovaTrust,INSTANT_TRANSFER,10,1',
    'UNSEEN_HUB_NT,UNSEEN_CASHOUT_MP,4480,30,NovaTrust,MeridianPay,INSTANT_TRANSFER,8,1',
    // Unseen Legitimate Retail Merchant
    'CUST_A1,FRESH_MART_HUB,65,8,ApexBank,CrestBank,MERCHANT_PAY,310,0',
    'CUST_A2,FRESH_MART_HUB,142,24,NovaTrust,CrestBank,MERCHANT_PAY,420,0',
    'CUST_A3,FRESH_MART_HUB,88,39,MeridianPay,CrestBank,MERCHANT_PAY,290,0',
    'CUST_A4,FRESH_MART_HUB,215,52,ApexBank,CrestBank,MERCHANT_PAY,510,0',
    'CUST_A5,FRESH_MART_HUB,49,68,NovaTrust,CrestBank,MERCHANT_PAY,380,0',
    'CUST_A6,FRESH_MART_HUB,175,85,MeridianPay,CrestBank,MERCHANT_PAY,620,0',
    'FRESH_MART_HUB,FRESH_MART_VAULT,680,290,CrestBank,CrestBank,BATCH_SETTLEMENT,450,0',
    // Normal P2P
    'CUST_A1,CUST_A2,120,110,ApexBank,NovaTrust,INSTANT_TRANSFER,310,0',
    'CUST_A3,CUST_A4,75,155,MeridianPay,ApexBank,INSTANT_TRANSFER,290,0',
  ];
  return rows.join('\n');
}
