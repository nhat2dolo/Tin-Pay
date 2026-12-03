import type {
  AnalysisTierUsed,
  FallbackReason,
  MergedEvidenceBundle,
} from "@/lib/core/gemini-analyzer";
import type { ExtractedIoc } from "@/lib/core/rule-engine";
import type { CaseStatus, FallbackMode, VerdictLevel } from "@/lib/db/schema";

export interface IocSightingSummary {
  entityType: "bank_account" | "phone" | "domain";
  entityDisplay: string;
  sightingCount: number;
  lastSeenAt: string;
}

export interface SimilarScamScriptSummary {
  id: string;
  group: string;
  snippet: string;
  similarity: number;
}

export interface AnalyzeApiResponse {
  caseId: string | null;
  persisted: boolean;
  caseStatus: CaseStatus | null;
  verdict: VerdictLevel;
  riskScore: number;
  fallbackMode: FallbackMode;
  fallbackReason: FallbackReason;
  tierUsed: AnalysisTierUsed;
  modelUsed: string | null;
  latencyMs: number;
  latencyBreakdown?: {
    dbReadMs: number;
    tier1Ms: number;
    reputationMs: number;
    embeddingMs?: number;
    aiMs: number;
    dbWriteMs: number;
  };
  iocSightings?: IocSightingSummary[];
  similarScripts?: SimilarScamScriptSummary[];
  rulesUnavailable?: boolean;
  maskedInputSummary: string;
  explanation: string;
  explanationVi: string;
  explanationEn: string;
  manipulationTactics: string[];
  manipulationTacticsVi: string[];
  manipulationTacticsEn: string[];
  extractedRecipientName: string | null;
  extractedChatSummaryVi: string | null;
  extractedChatSummaryEn: string | null;
  reverseQuestions: [string, string, string];
  matchedRuleIds: string[];
  iocs: ExtractedIoc[];
  evidenceBundle: MergedEvidenceBundle;
  tier1Verdict?: VerdictLevel;
  tier1RiskScore?: number;
}

export type AnalyzeStreamStatus = "analyzing_ai" | "slow_ai" | "done";

export interface EscalateApiResponse {
  ok?: boolean;
  error?: string;
  caseId?: string;
  status?: CaseStatus;
  alreadyEscalated?: boolean;
  verdict?: VerdictLevel;
  riskScore?: number;
}

export interface LocalImageState {
  fileName: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  qrDecodedFromOriginal: boolean;
  imageBase64: string;
  imageMimeType: "image/jpeg" | "image/png" | "image/webp";
}
