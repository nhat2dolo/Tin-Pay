import type {
  FraudEntityGraphData,
  FraudEntityGraphNode,
  WorkspaceCaseWithIocs,
} from "@/lib/core/entity-graph";
import type { OpsSession } from "@/lib/core/ops-session";
import type {
  EvaluatedRuleCandidate,
  RuleProposalResult,
} from "@/lib/core/rule-proposer";
import type {
  BacktestSummaryJson,
  RuleAction,
  RulePatternType,
  RuleStatus,
} from "@/lib/db/schema";
import type { BacktestReport } from "@/lib/core/backtest";

export interface WorkspaceRuleItem {
  id: string;
  name: string;
  status: RuleStatus;
  patternType: RulePatternType;
  patternValue: string;
  action: RuleAction;
  sourceCaseId: string | null;
  backtestSummary: BacktestSummaryJson | null;
  approvedBy: string | null;
  approvedAt: string | Date | null;
  createdAt: string | Date;
}

export interface WorkspaceOverviewStats {
  totalCases: number;
  escalatedCount: number;
  openCount: number;
  resolvedCount: number;
  activeRulesCount: number;
  draftRulesCount: number;
  archivedRulesCount: number;
  historicalTxCount: number;
  hubIocCount: number;
}

export interface WorkspaceOverviewResponse {
  cases: WorkspaceCaseWithIocs[];
  rules: WorkspaceRuleItem[];
  stats: WorkspaceOverviewStats;
  graph: FraudEntityGraphData;
  fetchedAt: string;
}

export interface WorkspaceSessionResponse {
  authenticated: boolean;
  session: OpsSession | null;
  passcodeRequired?: boolean;
}

export interface WorkspaceBacktestResponse extends RuleProposalResult {
  ok: true;
  caseId: string | null;
}

export interface WorkspaceApproveResponse {
  ok: true;
  rule: WorkspaceRuleItem;
  updatedExisting: boolean;
  backtest: BacktestReport;
}

export type WorkspaceGraphNodeSelection = FraudEntityGraphNode | null;
export type WorkspaceEvaluatedCandidate = EvaluatedRuleCandidate;

/**
 * Extracts a 6-digit NAPAS bank BIN from UI/IOC display strings like "MB (970422)".
 */
export function extractBankBinFromDisplay(display: string): string {
  const match = /\b(\d{6})\b/.exec(display);
  return match?.[1] ?? display.trim();
}
