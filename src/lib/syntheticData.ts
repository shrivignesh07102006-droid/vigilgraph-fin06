import {
  AccountNode,
  BankId,
  TransactionChannel,
  TransactionEdge,
} from './types';

export interface SyntheticNetworkOptions {
  extraMuleRings?: number;
  extraMerchants?: number;
  seed?: number;
}

export interface SyntheticNetworkData {
  nodes: AccountNode[];
  edges: TransactionEdge[];
}

const BANKS: BankId[] = ['ApexBank', 'CrestBank', 'NovaTrust', 'MeridianPay'];

// Deterministic Mulberry32 PRNG
function createRng(seed: number) {
  let state = seed >>> 0;
  return function next(): number {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(randRange(rng, min, max + 1));
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

// Base simulation start time: fixed deterministic UTC timestamp
const BASE_TIME_MS = Date.parse('2026-12-19T08:00:00.000Z');

function toIsoFromMinutes(minutesFromStart: number): string {
  return new Date(BASE_TIME_MS + Math.round(minutesFromStart * 60_000)).toISOString();
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  amount: number,
  minutesFromStart: number,
  channel: TransactionChannel
): TransactionEdge {
  return {
    id,
    source,
    target,
    amount: roundMoney(amount),
    timestamp: toIsoFromMinutes(minutesFromStart),
    minutesFromStart: Math.round(minutesFromStart * 10) / 10,
    channel,
  };
}

/**
 * Generates a realistic, 100% synthetic cross-bank transaction network
 * with planted mule topologies, legitimate high-volume hubs, and background activity.
 */
export function generateSyntheticNetwork(
  options: SyntheticNetworkOptions = {}
): SyntheticNetworkData {
  const { extraMuleRings = 0, extraMerchants = 0, seed = 4206 } = options;
  const rng = createRng(seed);

  const nodes: AccountNode[] = [];
  const edges: TransactionEdge[] = [];
  let edgeCounter = 1;
  const nextEdgeId = () => `tx-${String(edgeCounter++).padStart(4, '0')}`;

  // ---------------------------------------------------------------------------
  // 1. Planted Pattern 1 — Smurfing Fan-In / Fan-Out Ring (Ground Truth Mule)
  // 6 burner accounts (ApexBank & CrestBank) -> 1 NovaTrust Aggregator -> 2 MeridianPay cash-outs
  // ---------------------------------------------------------------------------
  const smurfBurners: AccountNode[] = [];
  for (let i = 1; i <= 6; i++) {
    const bank: BankId = i <= 3 ? 'ApexBank' : 'CrestBank';
    smurfBurners.push({
      id: `smurf-burner-${i}`,
      label: `Acct #SB-${100 + i}`,
      bank,
      role: 'mule_burner',
      isGroundTruthMule: true,
      groundTruthPattern: 'smurfing_ring',
      accountAgeDays: randInt(rng, 4, 22),
      avgBalance: roundMoney(randRange(rng, 120, 480)),
      deviceHash: i <= 3 ? 'DEV-9F2A' : 'DEV-7C4E',
      ipSubnet: i <= 3 ? '10.42.8.x' : '10.42.19.x',
    });
  }

  const smurfAggregator: AccountNode = {
    id: 'smurf-agg-1',
    label: 'NovaTrust Hub #NT-901',
    bank: 'NovaTrust',
    role: 'mule_aggregator',
    isGroundTruthMule: true,
    groundTruthPattern: 'smurfing_ring',
    accountAgeDays: 11,
    avgBalance: 310.5,
    deviceHash: 'DEV-7C4E',
    ipSubnet: '10.42.19.x',
  };

  const smurfCashouts: AccountNode[] = [
    {
      id: 'smurf-cashout-1',
      label: 'Meridian Vault #MP-41',
      bank: 'MeridianPay',
      role: 'mule_layer',
      isGroundTruthMule: true,
      groundTruthPattern: 'smurfing_ring',
      accountAgeDays: 9,
      avgBalance: 195.0,
      deviceHash: 'DEV-9F2A',
      ipSubnet: '10.42.8.x',
    },
    {
      id: 'smurf-cashout-2',
      label: 'Meridian Vault #MP-42',
      bank: 'MeridianPay',
      role: 'mule_layer',
      isGroundTruthMule: true,
      groundTruthPattern: 'smurfing_ring',
      accountAgeDays: 14,
      avgBalance: 240.0,
      deviceHash: 'DEV-7C4E',
      ipSubnet: '10.42.19.x',
    },
  ];

  nodes.push(...smurfBurners, smurfAggregator, ...smurfCashouts);

  // 6 burners send structured amounts ($850-$980) within a 20-minute window (t=30..48)
  let totalSmurfIn = 0;
  smurfBurners.forEach((burner, idx) => {
    const amt = roundMoney(randRange(rng, 860, 975));
    totalSmurfIn += amt;
    const t = 30 + idx * 3 + randRange(rng, 0, 1.5);
    edges.push(
      makeEdge(nextEdgeId(), burner.id, smurfAggregator.id, amt, t, 'INSTANT_TRANSFER')
    );
  });

  // Aggregator rapidly forwards >92% (e.g. 95%) out to 2 cash-out accounts within 8 minutes (t=51..55)
  const smurfOutTotal = totalSmurfIn * 0.955;
  const cashout1Amt = roundMoney(smurfOutTotal * 0.52);
  const cashout2Amt = roundMoney(smurfOutTotal * 0.48);
  edges.push(
    makeEdge(nextEdgeId(), smurfAggregator.id, smurfCashouts[0].id, cashout1Amt, 51.5, 'INSTANT_TRANSFER'),
    makeEdge(nextEdgeId(), smurfAggregator.id, smurfCashouts[1].id, cashout2Amt, 54.0, 'INSTANT_TRANSFER')
  );

  // ---------------------------------------------------------------------------
  // 2. Planted Pattern 2 — Rapid Cross-Bank Layering Chain (Ground Truth Mule)
  // 5-node hop chain: ApexBank -> CrestBank -> NovaTrust -> MeridianPay -> ApexBank
  // ~$14,500 moves across all 4 banks with <12 min hold times and >94% pass-through
  // ---------------------------------------------------------------------------
  const layerChainSpecs: Array<{ id: string; label: string; bank: BankId; age: number }> = [
    { id: 'layer-hop-1', label: 'Layer Entry #AP-71', bank: 'ApexBank', age: 16 },
    { id: 'layer-hop-2', label: 'Layer Relay #CB-72', bank: 'CrestBank', age: 12 },
    { id: 'layer-hop-3', label: 'Layer Relay #NT-73', bank: 'NovaTrust', age: 8 },
    { id: 'layer-hop-4', label: 'Layer Relay #MP-74', bank: 'MeridianPay', age: 19 },
    { id: 'layer-hop-5', label: 'Layer Exit #AP-75', bank: 'ApexBank', age: 15 },
  ];

  layerChainSpecs.forEach((spec, idx) => {
    nodes.push({
      id: spec.id,
      label: spec.label,
      bank: spec.bank,
      role: 'mule_layer',
      isGroundTruthMule: true,
      groundTruthPattern: 'rapid_layering',
      accountAgeDays: spec.age,
      avgBalance: roundMoney(randRange(rng, 150, 600)),
      deviceHash: idx < 3 ? 'DEV-4B8D' : 'DEV-2E11',
      ipSubnet: idx < 3 ? '10.77.3.x' : '10.77.9.x',
    });
  });

  let layerAmount = 14500;
  let layerTime = 95;
  for (let i = 0; i < layerChainSpecs.length - 1; i++) {
    edges.push(
      makeEdge(
        nextEdgeId(),
        layerChainSpecs[i].id,
        layerChainSpecs[i + 1].id,
        layerAmount,
        layerTime,
        'INSTANT_TRANSFER'
      )
    );
    layerAmount = roundMoney(layerAmount * 0.965); // >94% pass-through
    layerTime += randRange(rng, 5, 10); // <12 min hold time
  }

  // ---------------------------------------------------------------------------
  // 3. Planted Pattern 3 — Circular Round-Trip Cycle (Ground Truth Mule)
  // 4 cross-bank accounts sending funds in a closed loop A -> B -> C -> D -> A within 45 mins
  // ---------------------------------------------------------------------------
  const cycleSpecs: Array<{ id: string; label: string; bank: BankId; age: number }> = [
    { id: 'cycle-node-1', label: 'Cycle Node #CB-81', bank: 'CrestBank', age: 21 },
    { id: 'cycle-node-2', label: 'Cycle Node #NT-82', bank: 'NovaTrust', age: 18 },
    { id: 'cycle-node-3', label: 'Cycle Node #MP-83', bank: 'MeridianPay', age: 25 },
    { id: 'cycle-node-4', label: 'Cycle Node #AP-84', bank: 'ApexBank', age: 14 },
  ];

  cycleSpecs.forEach((spec, idx) => {
    nodes.push({
      id: spec.id,
      label: spec.label,
      bank: spec.bank,
      role: 'mule_layer',
      isGroundTruthMule: true,
      groundTruthPattern: 'circular_cycle',
      accountAgeDays: spec.age,
      avgBalance: roundMoney(randRange(rng, 300, 900)),
      deviceHash: idx % 2 === 0 ? 'DEV-8A3C' : `DEV-CYC-${idx}`,
      ipSubnet: idx % 2 === 0 ? '10.91.4.x' : `10.91.${10 + idx}.x`,
    });
  });

  let cycleAmt = 7800;
  let cycleTime = 140;
  for (let i = 0; i < cycleSpecs.length; i++) {
    const nextIdx = (i + 1) % cycleSpecs.length;
    edges.push(
      makeEdge(
        nextEdgeId(),
        cycleSpecs[i].id,
        cycleSpecs[nextIdx].id,
        cycleAmt,
        cycleTime,
        'INSTANT_TRANSFER'
      )
    );
    cycleAmt = roundMoney(cycleAmt * 0.97);
    cycleTime += randRange(rng, 8, 12); // Total loop ~30-40 mins (< 45 mins)
  }

  // ---------------------------------------------------------------------------
  // 4. Legitimate High-Volume Hub 1 — Retail Merchant ("MetroMart Retail Hub")
  // 14+ incoming customer payments across multiple banks, holds for hours, 1 scheduled batch settlement
  // ---------------------------------------------------------------------------
  const metroMartHub: AccountNode = {
    id: 'merchant-metromart',
    label: 'MetroMart Retail Hub',
    bank: 'ApexBank',
    role: 'merchant_hub',
    isGroundTruthMule: false,
    groundTruthPattern: 'legit_merchant',
    accountAgeDays: 412,
    avgBalance: 48500,
    deviceHash: 'DEV-MTRX-01',
    ipSubnet: '172.16.10.x',
  };
  const metroMartTreasury: AccountNode = {
    id: 'merchant-metromart-settlement',
    label: 'MetroMart Settlement Vault',
    bank: 'ApexBank',
    role: 'normal',
    isGroundTruthMule: false,
    groundTruthPattern: 'legit_merchant',
    accountAgeDays: 890,
    avgBalance: 320000,
    deviceHash: 'DEV-MTRX-02',
    ipSubnet: '172.16.11.x',
  };
  nodes.push(metroMartHub, metroMartTreasury);

  // ---------------------------------------------------------------------------
  // 5. Legitimate High-Volume Hub 2 — Corporate Payroll ("TechCore Payroll Hub")
  // 1 corporate treasury funding tx -> distributes fixed salary payouts to 10 employees on batch timestamp
  // ---------------------------------------------------------------------------
  const techCoreTreasury: AccountNode = {
    id: 'payroll-treasury',
    label: 'TechCore Corporate Treasury',
    bank: 'CrestBank',
    role: 'normal',
    isGroundTruthMule: false,
    groundTruthPattern: 'legit_payroll',
    accountAgeDays: 1240,
    avgBalance: 950000,
    deviceHash: 'DEV-TECH-01',
    ipSubnet: '172.20.1.x',
  };
  const techCorePayrollHub: AccountNode = {
    id: 'payroll-techcore',
    label: 'TechCore Payroll Hub',
    bank: 'CrestBank',
    role: 'payroll_hub',
    isGroundTruthMule: false,
    groundTruthPattern: 'legit_payroll',
    accountAgeDays: 685,
    avgBalance: 125000,
    deviceHash: 'DEV-TECH-02',
    ipSubnet: '172.20.2.x',
  };
  nodes.push(techCoreTreasury, techCorePayrollHub);

  const employeeNodes: AccountNode[] = [];
  for (let i = 1; i <= 10; i++) {
    employeeNodes.push({
      id: `employee-${i}`,
      label: `Employee #TC-${200 + i}`,
      bank: BANKS[i % BANKS.length],
      role: 'normal',
      isGroundTruthMule: false,
      groundTruthPattern: 'legit_payroll',
      accountAgeDays: randInt(rng, 220, 900),
      avgBalance: roundMoney(randRange(rng, 2400, 9500)),
      deviceHash: `DEV-EMP-${String(i).padStart(2, '0')}`,
      ipSubnet: `192.168.${10 + i}.x`,
    });
  }
  nodes.push(...employeeNodes);

  // Single corporate treasury funding tx at t=60
  const salaryAmounts = [3200, 3400, 2900, 4100, 3600, 3200, 3850, 4500, 3100, 3550];
  const totalPayroll = salaryAmounts.reduce((a, b) => a + b, 0);
  edges.push(
    makeEdge(
      nextEdgeId(),
      techCoreTreasury.id,
      techCorePayrollHub.id,
      totalPayroll,
      60,
      'BATCH_SETTLEMENT'
    )
  );

  // Distribute fixed salary payouts on a single batch timestamp (t=240, 3 hours later)
  employeeNodes.forEach((emp, idx) => {
    edges.push(
      makeEdge(
        nextEdgeId(),
        techCorePayrollHub.id,
        emp.id,
        salaryAmounts[idx],
        240,
        'BATCH_SETTLEMENT'
      )
    );
  });

  // ---------------------------------------------------------------------------
  // 6. Background Normal Activity (~18 everyday user accounts)
  // ---------------------------------------------------------------------------
  const normalUsers: AccountNode[] = [];
  for (let i = 1; i <= 18; i++) {
    normalUsers.push({
      id: `user-${i}`,
      label: `Customer #U-${300 + i}`,
      bank: BANKS[(i - 1) % BANKS.length],
      role: 'normal',
      isGroundTruthMule: false,
      groundTruthPattern: 'none',
      accountAgeDays: randInt(rng, 180, 1100),
      avgBalance: roundMoney(randRange(rng, 1100, 8500)),
      deviceHash: `DEV-USR-${String(i).padStart(2, '0')}`,
      ipSubnet: `192.168.${50 + i}.x`,
    });
  }
  nodes.push(...normalUsers);

  // 16 customer retail payments to MetroMart Retail Hub across multiple banks (t=10..115)
  let metroMartTotal = 0;
  for (let i = 0; i < 16; i++) {
    const payer = normalUsers[i % normalUsers.length];
    const amt = roundMoney(randRange(rng, 24, 345)); // diverse small retail amounts
    metroMartTotal += amt;
    const t = 10 + i * 6.5 + randRange(rng, 0, 2);
    edges.push(
      makeEdge(nextEdgeId(), payer.id, metroMartHub.id, amt, t, 'MERCHANT_PAY')
    );
  }
  // MetroMart holds funds for hours, then 1 scheduled batch settlement at t=360 (4+ hours after last customer tx)
  edges.push(
    makeEdge(
      nextEdgeId(),
      metroMartHub.id,
      metroMartTreasury.id,
      roundMoney(metroMartTotal * 0.92),
      360,
      'BATCH_SETTLEMENT'
    )
  );

  // Normal peer-to-peer transfers among everyday users & employees (~70 txs)
  const everydayPool = [...normalUsers, ...employeeNodes];
  for (let i = 0; i < 70; i++) {
    const srcIdx = randInt(rng, 0, everydayPool.length - 1);
    let dstIdx = randInt(rng, 0, everydayPool.length - 1);
    if (dstIdx === srcIdx) {
      dstIdx = (srcIdx + 1) % everydayPool.length;
    }
    const amt = roundMoney(randRange(rng, 18, 420));
    const t = randRange(rng, 15, 340);
    edges.push(
      makeEdge(
        nextEdgeId(),
        everydayPool[srcIdx].id,
        everydayPool[dstIdx].id,
        amt,
        t,
        'INSTANT_TRANSFER'
      )
    );
  }

  // Optional extra planted rings/merchants
  let current: SyntheticNetworkData = { nodes, edges };
  for (let r = 0; r < extraMuleRings; r++) {
    current = appendMuleRing(current.nodes, current.edges, seed + 100 + r);
  }
  for (let m = 0; m < extraMerchants; m++) {
    current = appendMerchantHub(current.nodes, current.edges, seed + 500 + m);
  }

  return current;
}

/**
 * Dynamically appends a new synthetic Smurfing Mule Ring to an existing network.
 */
export function appendMuleRing(
  existingNodes: AccountNode[],
  existingEdges: TransactionEdge[],
  seed = Date.now()
): SyntheticNetworkData {
  const rng = createRng(seed);
  const ringNum =
    existingNodes.filter((n) => n.role === 'mule_aggregator').length + 1;
  const prefix = `dyn-ring-${ringNum}`;
  let edgeSeq = existingEdges.length + 1;
  const nextId = () => `tx-${String(edgeSeq++).padStart(4, '0')}`;

  const baseMin = 380 + ringNum * 35;
  const newNodes: AccountNode[] = [];
  const newEdges: TransactionEdge[] = [];

  for (let i = 1; i <= 5; i++) {
    const bank: BankId = i <= 3 ? 'ApexBank' : 'CrestBank';
    newNodes.push({
      id: `${prefix}-burner-${i}`,
      label: `Dyn Burner #${ringNum}-${i}`,
      bank,
      role: 'mule_burner',
      isGroundTruthMule: true,
      groundTruthPattern: 'smurfing_ring',
      accountAgeDays: randInt(rng, 3, 18),
      avgBalance: roundMoney(randRange(rng, 100, 350)),
      deviceHash: `DEV-DYN-${ringNum}`,
      ipSubnet: `10.88.${ringNum}.x`,
    });
  }

  const agg: AccountNode = {
    id: `${prefix}-agg`,
    label: `Dyn Aggregator #${ringNum}`,
    bank: 'NovaTrust',
    role: 'mule_aggregator',
    isGroundTruthMule: true,
    groundTruthPattern: 'smurfing_ring',
    accountAgeDays: randInt(rng, 5, 15),
    avgBalance: 220,
    deviceHash: `DEV-DYN-${ringNum}`,
    ipSubnet: `10.88.${ringNum}.x`,
  };

  const cashout: AccountNode = {
    id: `${prefix}-cashout`,
    label: `Dyn Cashout #${ringNum}`,
    bank: 'MeridianPay',
    role: 'mule_layer',
    isGroundTruthMule: true,
    groundTruthPattern: 'smurfing_ring',
    accountAgeDays: randInt(rng, 6, 16),
    avgBalance: 180,
    deviceHash: `DEV-DYN-${ringNum}`,
    ipSubnet: `10.88.${ringNum}.x`,
  };

  newNodes.push(agg, cashout);

  let totalIn = 0;
  for (let i = 0; i < 5; i++) {
    const amt = roundMoney(randRange(rng, 880, 960));
    totalIn += amt;
    newEdges.push(
      makeEdge(nextId(), newNodes[i].id, agg.id, amt, baseMin + i * 2.5, 'INSTANT_TRANSFER')
    );
  }

  newEdges.push(
    makeEdge(
      nextId(),
      agg.id,
      cashout.id,
      roundMoney(totalIn * 0.95),
      baseMin + 15,
      'INSTANT_TRANSFER'
    )
  );

  return {
    nodes: [...existingNodes, ...newNodes],
    edges: [...existingEdges, ...newEdges],
  };
}

/**
 * Dynamically appends a new Legitimate Retail Merchant Hub to an existing network.
 */
export function appendMerchantHub(
  existingNodes: AccountNode[],
  existingEdges: TransactionEdge[],
  seed = Date.now()
): SyntheticNetworkData {
  const rng = createRng(seed);
  const mNum = existingNodes.filter((n) => n.role === 'merchant_hub').length + 1;
  const prefix = `dyn-merchant-${mNum}`;
  let edgeSeq = existingEdges.length + 1;
  const nextId = () => `tx-${String(edgeSeq++).padStart(4, '0')}`;

  const bank = BANKS[mNum % BANKS.length];
  const hub: AccountNode = {
    id: `${prefix}-hub`,
    label: `ApexGoods Merchant #${mNum}`,
    bank,
    role: 'merchant_hub',
    isGroundTruthMule: false,
    groundTruthPattern: 'legit_merchant',
    accountAgeDays: randInt(rng, 320, 750),
    avgBalance: 42000,
  };

  const vault: AccountNode = {
    id: `${prefix}-vault`,
    label: `ApexGoods Treasury #${mNum}`,
    bank,
    role: 'normal',
    isGroundTruthMule: false,
    groundTruthPattern: 'legit_merchant',
    accountAgeDays: 800,
    avgBalance: 250000,
  };

  const payers = existingNodes.filter((n) => n.role === 'normal').slice(0, 12);
  const newEdges: TransactionEdge[] = [];
  let totalIn = 0;

  payers.forEach((payer, idx) => {
    const amt = roundMoney(randRange(rng, 19, 290));
    totalIn += amt;
    newEdges.push(
      makeEdge(nextId(), payer.id, hub.id, amt, 50 + idx * 8, 'MERCHANT_PAY')
    );
  });

  if (payers.length > 0) {
    newEdges.push(
      makeEdge(
        nextId(),
        hub.id,
        vault.id,
        roundMoney(totalIn * 0.9),
        340,
        'BATCH_SETTLEMENT'
      )
    );
  }

  return {
    nodes: [...existingNodes, hub, vault],
    edges: [...existingEdges, ...newEdges],
  };
}
