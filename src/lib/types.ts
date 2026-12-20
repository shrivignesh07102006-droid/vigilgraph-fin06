export type BankId = 'ApexBank' | 'CrestBank' | 'NovaTrust' | 'MeridianPay';

export type AccountRole =
  | 'normal'
  | 'merchant_hub'
  | 'payroll_hub'
  | 'mule_aggregator'
  | 'mule_layer'
  | 'mule_burner';

export type GroundTruthPattern =
  | 'none'
  | 'smurfing_ring'
  | 'rapid_layering'
  | 'circular_cycle'
  | 'legit_merchant'
  | 'legit_payroll';

export interface AccountNode {
  id: string;
  label: string;
  bank: BankId;
  role: AccountRole;
  isGroundTruthMule: boolean;
  groundTruthPattern: GroundTruthPattern;
  accountAgeDays: number;
  avgBalance: number;
  deviceHash?: string;
  ipSubnet?: string;
}

export type TransactionChannel =
  | 'INSTANT_TRANSFER'
  | 'BATCH_SETTLEMENT'
  | 'MERCHANT_PAY';

export interface TransactionEdge {
  id: string;
  source: string;
  target: string;
  amount: number;
  timestamp: string; // ISO string
  minutesFromStart: number;
  channel: TransactionChannel;
}

export interface ReasonCode {
  code: string;
  label: string;
  impact: number;
  type: 'risk' | 'dampener';
  explanation: string;
}

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface NodeGraphMetrics {
  inDegree: number;
  outDegree: number;
  totalInflow: number;
  totalOutflow: number;
  passThroughRatio: number;
  avgHoldTimeMins: number;
  crossBankCount: number;
  inCycle: boolean;
}

export interface NodeRiskResult {
  accountId: string;
  riskScore: number; // 0-100 (final propagatedRiskScore)
  intrinsicScore: number;
  neighborContagionScore: number;
  propagatedRiskScore: number;
  dampenerOffset: number;
  betweennessCentrality: number;
  sharedDevicePeers: number;
  riskLevel: RiskLevel;
  isFlagged: boolean;
  naiveVolumeFlagged: boolean;
  reasonCodes: ReasonCode[];
  metrics: NodeGraphMetrics;
}

export interface LiveTransferEvaluation {
  verdict: 'BLOCK' | 'STEP_UP_REVIEW' | 'APPROVE';
  riskScore: number;
  latencyMs: number;
  triggeredSignals: string[];
  narrative: string;
}

export interface DetectedCluster {
  id: string;
  name: string;
  patternType: string;
  nodeIds: string[];
  totalVolume: number;
  avgRiskScore: number;
  banksInvolved: BankId[];
  summary: string;
}

export interface EvaluationMetrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1Score: number;
  falsePositiveRate: number;
}

export interface AnalysisSnapshot {
  nodes: AccountNode[];
  edges: TransactionEdge[];
  riskResults: Record<string, NodeRiskResult>;
  clusters: DetectedCluster[];
  vigilMetrics: EvaluationMetrics;
  naiveBaselineMetrics: EvaluationMetrics;
}
