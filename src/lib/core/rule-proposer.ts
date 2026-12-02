import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import {
  runHistoricalBacktest,
  type BacktestReport,
  type HistoricalTransactionInput,
} from "@/lib/core/backtest";
import type { WorkspaceCaseWithIocs } from "@/lib/core/entity-graph";
import { maskPiiText } from "@/lib/core/prompt-guard";
import { foldVietnamese, type ActiveFraudRule } from "@/lib/core/rule-engine";
import { isOfficialVnDomain } from "@/lib/core/url-forensics";
import type { RuleAction, RulePatternType, VerdictLevel } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";

export const PROPOSER_GEMINI_TIMEOUT_MS = 7_000;

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const BANK_BIN_REGEX = /^\d{6}$/;
const DOMAIN_HOST_REGEX = /^[a-z0-9.-]+\.[a-z]{2,}$/;
const SCAM_PATTERN_REGEX = /^[a-z0-9_]{3,64}$/;

export interface DeterministicRuleCandidate {
  id: string;
  name: string;
  patternType: RulePatternType;
  patternValue: string;
  action: RuleAction;
  displayLabel: string;
  sourceType:
    | "case_ioc_key"
    | "case_ioc_display"
    | "qr_purpose"
    | "custom";
}

export interface EvaluatedRuleCandidate extends DeterministicRuleCandidate {
  backtest: BacktestReport;
  rationaleVi: string;
  rationaleEn: string;
}

export interface RuleProposalResult {
  candidates: EvaluatedRuleCandidate[];
  recommendedIndex: number;
  sourceCaseVerdict: VerdictLevel | null;
  isCleanSourceCase: boolean;
  advisoryTier: "gemini_flash_lite" | "deterministic";
  advisoryModel: string | null;
  advisorySummaryVi: string;
  advisorySummaryEn: string;
  historicalTxCount: number;
}

const ProposerAiSchema = z.object({
  summaryVi: z.string().min(1).max(600),
  summaryEn: z.string().min(1).max(600),
  rationalesVi: z.array(z.string().min(1).max(240)).max(3),
  rationalesEn: z.array(z.string().min(1).max(240)).max(3),
});

function getProposerAiJsonSchema(): Record<string, unknown> {
  const raw = z.toJSONSchema(ProposerAiSchema) as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key !== "$schema") {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

function thinkingConfigForModel(model: string) {
  if (model.startsWith("gemini-3")) {
    return {
      thinkingLevel: ThinkingLevel.MINIMAL,
      includeThoughts: false,
    };
  }
  return {
    thinkingBudget: 0,
  };
}

/**
 * Validates and canonicalizes a rule pattern value strictly by `patternType`.
 * Rejects malformed HMAC hex digests, short (<4 char) keywords, and malformed domains/BINs.
 */
export function validateRulePatternValue(
  patternType: RulePatternType,
  rawValue: string
): { ok: true; normalizedValue: string } | { ok: false; errorCode: string } {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { ok: false, errorCode: "EMPTY_PATTERN_VALUE" };
  }

  switch (patternType) {
    case "bank_account_hmac":
    case "phone_hmac": {
      const normalized = trimmed.toLowerCase();
      if (!SHA256_HEX_REGEX.test(normalized)) {
        return { ok: false, errorCode: "INVALID_HMAC_PATTERN_VALUE" };
      }
      return { ok: true, normalizedValue: normalized };
    }
    case "bank_bin": {
      if (!BANK_BIN_REGEX.test(trimmed)) {
        return { ok: false, errorCode: "INVALID_BANK_BIN" };
      }
      return { ok: true, normalizedValue: trimmed };
    }
    case "domain": {
      const host = trimmed.toLowerCase().replace(/\.+$/, "");
      if (
        host.length < 4 ||
        host.length > 253 ||
        host.includes("://") ||
        host.includes("/") ||
        /\s/.test(host) ||
        !DOMAIN_HOST_REGEX.test(host)
      ) {
        return { ok: false, errorCode: "INVALID_DOMAIN_PATTERN" };
      }
      return { ok: true, normalizedValue: host };
    }
    case "domain_keyword": {
      const kw = trimmed.toLowerCase();
      if (kw.length < 4) {
        return { ok: false, errorCode: "PATTERN_VALUE_TOO_SHORT" };
      }
      if (kw.length > 120) {
        return { ok: false, errorCode: "PATTERN_VALUE_TOO_LONG" };
      }
      return { ok: true, normalizedValue: kw };
    }
    case "qr_purpose_keyword": {
      const kw = foldVietnamese(trimmed).replace(/\s+/g, " ").trim();
      if (kw.length < 4) {
        return { ok: false, errorCode: "PATTERN_VALUE_TOO_SHORT" };
      }
      if (kw.length > 120) {
        return { ok: false, errorCode: "PATTERN_VALUE_TOO_LONG" };
      }
      return { ok: true, normalizedValue: kw };
    }
    case "scam_pattern": {
      const slug = trimmed.toLowerCase();
      if (!SCAM_PATTERN_REGEX.test(slug)) {
        return { ok: false, errorCode: "INVALID_SCAM_PATTERN" };
      }
      return { ok: true, normalizedValue: slug };
    }
  }
}

function cleanPurposeKeyword(purposeMasked: string | null): string | null {
  if (!purposeMasked) return null;
  const withoutMasks = purposeMasked
    .replace(/\[[A-Z0-9_]+\]/g, " ")
    .replace(/\*{3,}[0-9]*/g, " ");
  const folded = foldVietnamese(withoutMasks).replace(/\s+/g, " ").trim();
  if (folded.length < 6 || folded.length > 80) {
    return null;
  }
  return folded;
}

/**
 * Extracts 1-3 deterministic, schema-valid candidate rules directly from a scan case's
 * persisted IOCs and VietQR metadata without letting AI invent HMAC hashes.
 * - `bank_account_hmac` & `phone_hmac` strictly read `ioc.entityKey` (64-char HMAC hex).
 * - `domain` & `scam_pattern` strictly read `ioc.entityDisplay` (normalized readable text).
 */
export function extractDeterministicRuleCandidates(
  scanCase: WorkspaceCaseWithIocs
): DeterministicRuleCandidate[] {
  const candidates: DeterministicRuleCandidate[] = [];
  const seen = new Set<string>();

  const pushUnique = (candidate: DeterministicRuleCandidate) => {
    const composite = `${candidate.patternType}:${candidate.patternValue}`;
    if (seen.has(composite)) return;
    seen.add(composite);
    candidates.push(candidate);
  };

  // 1. Exact mule bank account HMAC (IOC entityKey ONLY)
  for (const ioc of scanCase.iocs) {
    if (ioc.entityType !== "bank_account") continue;
    const checked = validateRulePatternValue("bank_account_hmac", ioc.entityKey);
    if (!checked.ok) continue;
    const safeDisplay = maskPiiText(ioc.entityDisplay);
    pushUnique({
      id: `cand-bank-acct-${candidates.length + 1}`,
      name: `Block mule account ${safeDisplay}`,
      patternType: "bank_account_hmac",
      patternValue: checked.normalizedValue,
      action: "BLOCK",
      displayLabel: safeDisplay,
      sourceType: "case_ioc_key",
    });
  }

  // 2. Suspicious domain (IOC entityDisplay ONLY, excluding official VN allowlist)
  for (const ioc of scanCase.iocs) {
    if (ioc.entityType !== "domain") continue;
    const checked = validateRulePatternValue("domain", ioc.entityDisplay);
    if (!checked.ok || isOfficialVnDomain(checked.normalizedValue)) continue;
    pushUnique({
      id: `cand-domain-${candidates.length + 1}`,
      name: `Block domain ${checked.normalizedValue}`,
      patternType: "domain",
      patternValue: checked.normalizedValue,
      action: "BLOCK",
      displayLabel: checked.normalizedValue,
      sourceType: "case_ioc_display",
    });
  }

  // 3. VietQR Tag 62.08 purpose keyword
  const purposeKw = cleanPurposeKeyword(
    scanCase.evidenceBundle.vietqr?.purposeMasked ?? null
  );
  if (purposeKw && candidates.length < 3) {
    pushUnique({
      id: `cand-purpose-${candidates.length + 1}`,
      name: `Block QR purpose '${purposeKw}'`,
      patternType: "qr_purpose_keyword",
      patternValue: purposeKw,
      action: "BLOCK",
      displayLabel: purposeKw,
      sourceType: "qr_purpose",
    });
  }

  // 4. Phone HMAC if still under 3 (IOC entityKey ONLY)
  if (candidates.length < 3) {
    for (const ioc of scanCase.iocs) {
      if (ioc.entityType !== "phone") continue;
      const checked = validateRulePatternValue("phone_hmac", ioc.entityKey);
      if (!checked.ok) continue;
      const safeDisplay = maskPiiText(ioc.entityDisplay);
      pushUnique({
        id: `cand-phone-${candidates.length + 1}`,
        name: `Block reporter phone ${safeDisplay}`,
        patternType: "phone_hmac",
        patternValue: checked.normalizedValue,
        action: "BLOCK",
        displayLabel: safeDisplay,
        sourceType: "case_ioc_key",
      });
      if (candidates.length >= 3) break;
    }
  }

  // 5. Fallback scam_pattern slug (IOC entityDisplay ONLY)
  if (candidates.length < 3) {
    for (const ioc of scanCase.iocs) {
      if (ioc.entityType !== "scam_pattern") continue;
      const checked = validateRulePatternValue("scam_pattern", ioc.entityDisplay);
      if (!checked.ok) continue;
      pushUnique({
        id: `cand-pattern-${candidates.length + 1}`,
        name: `Mitigate scam pattern ${checked.normalizedValue}`,
        patternType: "scam_pattern",
        patternValue: checked.normalizedValue,
        // Category slugs are heuristic: capped at COOLING_OFF (see rule-safety.maxActionForPattern).
        action: "COOLING_OFF",
        displayLabel: checked.normalizedValue,
        sourceType: "case_ioc_display",
      });
      if (candidates.length >= 3) break;
    }
  }

  return candidates.slice(0, 3);
}

const PATTERN_SPECIFICITY_RANK: Record<RulePatternType, number> = {
  bank_account_hmac: 0,
  domain: 1,
  qr_purpose_keyword: 2,
  phone_hmac: 3,
  domain_keyword: 4,
  scam_pattern: 5,
  bank_bin: 6,
};

function selectRecommendedCandidateIndex(
  items: ReadonlyArray<{
    candidate: DeterministicRuleCandidate;
    backtest: BacktestReport;
  }>
): number {
  if (items.length <= 1) return 0;

  let bestIndex = 0;
  for (let i = 1; i < items.length; i += 1) {
    const curr = items[i]!;
    const best = items[bestIndex]!;

    const currClean = curr.backtest.falsePositives === 0 ? 0 : 1;
    const bestClean = best.backtest.falsePositives === 0 ? 0 : 1;
    if (currClean !== bestClean) {
      if (currClean < bestClean) bestIndex = i;
      continue;
    }

    if (curr.backtest.newlyCaughtScams !== best.backtest.newlyCaughtScams) {
      if (curr.backtest.newlyCaughtScams > best.backtest.newlyCaughtScams) {
        bestIndex = i;
      }
      continue;
    }

    if (curr.backtest.falsePositiveRate !== best.backtest.falsePositiveRate) {
      if (curr.backtest.falsePositiveRate < best.backtest.falsePositiveRate) {
        bestIndex = i;
      }
      continue;
    }

    if (
      PATTERN_SPECIFICITY_RANK[curr.candidate.patternType] <
      PATTERN_SPECIFICITY_RANK[best.candidate.patternType]
    ) {
      bestIndex = i;
    }
  }
  return bestIndex;
}

function buildDeterministicRationale(
  candidate: DeterministicRuleCandidate,
  bt: BacktestReport,
  isCleanSourceCase: boolean
): { rationaleVi: string; rationaleEn: string } {
  const fprPct = (bt.falsePositiveRate * 100).toFixed(1);
  if (isCleanSourceCase) {
    return {
      rationaleVi: `Lưu ý: Ca gốc đang là ALLOW (rủi ro thấp), dù mô phỏng lịch sử cho ${bt.falsePositives} chặn nhầm (${fprPct}% FPR). Chỉ Approve nếu đã xác minh thủ công đây thực sự là lừa đảo.`,
      rationaleEn: `Caution: Source case is rated ALLOW (low risk), despite ${bt.falsePositives} historical false positives (${fprPct}% FPR). Approve only after manual fraud confirmation.`,
    };
  }

  if (bt.falsePositives > 0) {
    return {
      rationaleVi: `Cảnh báo: Chặn nhầm ${bt.falsePositives} giao dịch sạch (FPR ${fprPct}%). Cân nhắc rule hẹp hơn như bank_account_hmac hoặc qr_purpose_keyword.`,
      rationaleEn: `Warning: Blocks ${bt.falsePositives} clean transactions (${fprPct}% FPR). Prefer narrower rules such as bank_account_hmac or qr_purpose_keyword.`,
    };
  }

  if (bt.newlyCaughtScams === 0) {
    return {
      rationaleVi: `Zero-Day đích danh · 0% FPR: Thực thể mới chưa có tiền sử trong ${bt.total} giao dịch mẫu; an toàn không chặn nhầm ${bt.totalClean} giao dịch sạch.`,
      rationaleEn: `Targeted Zero-Day · 0% FPR: Fresh entity not previously present in the ${bt.total} corpus transactions; zero false positives across ${bt.totalClean} clean transfers.`,
    };
  }

  return {
    rationaleVi: `An toàn (0% FPR): Bắt thêm ${bt.newlyCaughtScams} ca lừa đảo mới (${bt.caughtScams}/${bt.totalScams} tổng ca scam), không chặn nhầm ${bt.totalClean} giao dịch sạch.`,
    rationaleEn: `Safe (0% FPR): Newly catches ${bt.newlyCaughtScams} scam cases (${bt.caughtScams}/${bt.totalScams} total scams) with zero false positives across ${bt.totalClean} clean transactions.`,
  };
}

function buildDeterministicSummary(
  items: ReadonlyArray<{
    candidate: DeterministicRuleCandidate;
    backtest: BacktestReport;
  }>,
  recommendedIndex: number,
  isCleanSourceCase: boolean
): { summaryVi: string; summaryEn: string } {
  if (items.length === 0) {
    return {
      summaryVi:
        "Ca này chưa có đủ IOC đặc trưng để tự đề xuất rule. Chuyên viên có thể nhập Rule tùy chỉnh để chạy Historical Backtest.",
      summaryEn:
        "No distinctive IOCs extracted for auto-proposal. Use Custom Rule Backtest to simulate a manual rule.",
    };
  }

  if (isCleanSourceCase || recommendedIndex < 0) {
    return {
      summaryVi:
        "Ca gốc đang ở mức ALLOW (an toàn / rủi ro thấp). Hệ thống tắt khuyến nghị tự động để tránh tạo rule chặn nhầm khách hàng thật — vui lòng kiểm tra thủ công trước khi Approve.",
      summaryEn:
        "Source case is rated ALLOW (low risk). Auto-recommendation is disabled to prevent blocking legitimate transfers — review manually before approving.",
    };
  }

  const best = items[recommendedIndex]!;
  const fprPct = (best.backtest.falsePositiveRate * 100).toFixed(1);
  if (best.backtest.falsePositives > 0) {
    return {
      summaryVi: `Đề xuất ${best.candidate.name} đang có ${best.backtest.falsePositives} ca chặn nhầm (${fprPct}% FPR). Kiểm tra kỹ mã giao dịch ảnh hưởng trước khi Approve.`,
      summaryEn: `Recommended candidate ${best.candidate.name} has ${best.backtest.falsePositives} false positives (${fprPct}% FPR). Review affected clean transactions before approving.`,
    };
  }

  if (best.backtest.newlyCaughtScams === 0) {
    return {
      summaryVi: `Đề xuất Zero-Day đích danh "${best.candidate.name}" (${best.candidate.patternType}): 0.0% FPR trên ${best.backtest.totalClean} giao dịch sạch, sẵn sàng chặn lặp lại đối với thực thể mới này.`,
      summaryEn: `Targeted Zero-Day "${best.candidate.name}" (${best.candidate.patternType}): 0.0% FPR across ${best.backtest.totalClean} clean transactions, stopping repeat attacks from this fresh entity.`,
    };
  }

  return {
    summaryVi: `Khuyến nghị duyệt "${best.candidate.name}" (${best.candidate.patternType}): đạt 0.0% FPR trên ${best.backtest.totalClean} giao dịch sạch và bắt thêm ${best.backtest.newlyCaughtScams} ca lừa đảo.`,
    summaryEn: `Recommended "${best.candidate.name}" (${best.candidate.patternType}): 0.0% FPR across ${best.backtest.totalClean} clean transactions while newly catching ${best.backtest.newlyCaughtScams} scams.`,
  };
}

async function generateOptionalGeminiAdvisory(params: {
  scanCase?: WorkspaceCaseWithIocs;
  evaluated: ReadonlyArray<{
    candidate: DeterministicRuleCandidate;
    backtest: BacktestReport;
  }>;
  recommendedIndex: number;
  isCleanSourceCase: boolean;
}): Promise<{
  ok: true;
  model: string;
  summaryVi: string;
  summaryEn: string;
  rationalesVi: string[];
  rationalesEn: string[];
} | null> {
  const env = getServerEnv();
  if (!env.GEMINI_API_KEY || params.evaluated.length === 0) {
    return null;
  }

  const model = env.GEMINI_PRIMARY_MODEL;
  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, PROPOSER_GEMINI_TIMEOUT_MS);

  const safePayload = {
    caseVerdict: params.scanCase?.verdict ?? null,
    isCleanSourceCase: params.isCleanSourceCase,
    caseRiskScore: params.scanCase?.riskScore ?? null,
    maskedCaseSummary: params.scanCase
      ? maskPiiText(params.scanCase.maskedInputSummary).slice(0, 300)
      : "Custom Rule Simulation",
    recommendedIndex: params.recommendedIndex,
    candidates: params.evaluated.map((item, index) => ({
      index,
      name: item.candidate.name,
      patternType: item.candidate.patternType,
      action: item.candidate.action,
      displayLabel: item.candidate.displayLabel,
      metrics: {
        newlyCaughtScams: item.backtest.newlyCaughtScams,
        caughtScams: item.backtest.caughtScams,
        totalScams: item.backtest.totalScams,
        falsePositives: item.backtest.falsePositives,
        falsePositiveRate: item.backtest.falsePositiveRate,
        precision: item.backtest.precision,
        recall: item.backtest.recall,
      },
    })),
  };

  const systemInstruction = [
    "You are Tin Pay's Fraud Ops Backtest Reviewer.",
    "Write concise Vietnamese and English recommendations strictly grounded in the numeric Historical Backtest metrics provided.",
    "Do NOT invent HMAC hashes or change pattern types. Never include raw bank accounts, phone numbers, or CCCD.",
    "If isCleanSourceCase is true (caseVerdict === 'ALLOW'), explicitly warn NOT to auto-recommend blocking legitimate entities and advise manual review.",
    "For risky cases when newlyCaughtScams === 0 and falsePositives === 0, clearly explain it as a Targeted Zero-Day rule (fresh entity with 0% FPR).",
    "Always warn clearly if falsePositives > 0.",
  ].join(" ");

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `<backtest_context>\n${JSON.stringify(safePayload)}\n</backtest_context>`,
            },
          ],
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: getProposerAiJsonSchema(),
        maxOutputTokens: 512,
        temperature: 0.2,
        thinkingConfig: thinkingConfigForModel(model),
        abortSignal: controller.signal,
      },
    });

    const raw = response.text?.trim() ?? "";
    if (!raw) return null;
    const parsed = ProposerAiSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;

    return {
      ok: true,
      model,
      summaryVi: maskPiiText(parsed.data.summaryVi),
      summaryEn: maskPiiText(parsed.data.summaryEn),
      rationalesVi: parsed.data.rationalesVi.map((r) => maskPiiText(r)),
      rationalesEn: parsed.data.rationalesEn.map((r) => maskPiiText(r)),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "error";
    console.warn("[tinpay:rule-proposer]", {
      model,
      reason: timedOut ? "timeout" : message.slice(0, 60),
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Combines deterministic candidate extraction (or validated custom rule), exact
 * Historical Backtest simulation, and optional bounded Gemini Flash-Lite commentary.
 */
export async function proposeAndBacktestRules(params: {
  scanCase?: WorkspaceCaseWithIocs;
  customCandidate?: {
    name?: string;
    patternType: RulePatternType;
    patternValue: string;
    action: RuleAction;
  };
  historicalTransactions: readonly HistoricalTransactionInput[];
  existingActiveRules: readonly ActiveFraudRule[];
}): Promise<RuleProposalResult> {
  const rawCandidates: DeterministicRuleCandidate[] = [];

  if (params.customCandidate) {
    const validated = validateRulePatternValue(
      params.customCandidate.patternType,
      params.customCandidate.patternValue
    );
    if (!validated.ok) {
      throw new Error(validated.errorCode);
    }
    const safeDisplay =
      params.customCandidate.patternType === "bank_account_hmac" ||
      params.customCandidate.patternType === "phone_hmac"
        ? `hmac:${validated.normalizedValue.slice(0, 10)}…`
        : validated.normalizedValue;

    rawCandidates.push({
      id: "cand-custom-1",
      name:
        params.customCandidate.name?.trim() ||
        `Custom ${params.customCandidate.patternType}: ${safeDisplay}`,
      patternType: params.customCandidate.patternType,
      patternValue: validated.normalizedValue,
      action: params.customCandidate.action,
      displayLabel: safeDisplay,
      sourceType: "custom",
    });
  } else if (params.scanCase) {
    rawCandidates.push(...extractDeterministicRuleCandidates(params.scanCase));
  }

  const evaluatedPairs = rawCandidates.map((candidate) => ({
    candidate,
    backtest: runHistoricalBacktest(
      {
        patternType: candidate.patternType,
        patternValue: candidate.patternValue,
        action: candidate.action,
      },
      params.historicalTransactions,
      { existingActiveRules: params.existingActiveRules }
    ),
  }));

  const sourceCaseVerdict: VerdictLevel | null = params.customCandidate
    ? null
    : (params.scanCase?.verdict ?? null);
  const isCleanSourceCase = sourceCaseVerdict === "ALLOW";

  const recommendedIndex =
    isCleanSourceCase || evaluatedPairs.length === 0
      ? -1
      : selectRecommendedCandidateIndex(evaluatedPairs);
  const detSummary = buildDeterministicSummary(
    evaluatedPairs,
    recommendedIndex,
    isCleanSourceCase
  );
  const detRationales = evaluatedPairs.map((pair) =>
    buildDeterministicRationale(pair.candidate, pair.backtest, isCleanSourceCase)
  );

  const aiAdvisory = await generateOptionalGeminiAdvisory({
    scanCase: params.scanCase,
    evaluated: evaluatedPairs,
    recommendedIndex,
    isCleanSourceCase,
  });

  const candidates: EvaluatedRuleCandidate[] = evaluatedPairs.map(
    (pair, index) => ({
      ...pair.candidate,
      backtest: pair.backtest,
      rationaleVi:
        aiAdvisory?.rationalesVi[index] ?? detRationales[index]!.rationaleVi,
      rationaleEn:
        aiAdvisory?.rationalesEn[index] ?? detRationales[index]!.rationaleEn,
    })
  );

  return {
    candidates,
    recommendedIndex,
    sourceCaseVerdict,
    isCleanSourceCase,
    advisoryTier: aiAdvisory ? "gemini_flash_lite" : "deterministic",
    advisoryModel: aiAdvisory?.model ?? null,
    advisorySummaryVi: aiAdvisory?.summaryVi ?? detSummary.summaryVi,
    advisorySummaryEn: aiAdvisory?.summaryEn ?? detSummary.summaryEn,
    historicalTxCount: params.historicalTransactions.length,
  };
}
