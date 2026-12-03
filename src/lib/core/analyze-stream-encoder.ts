import type {
  AnalyzeApiResponse,
  IocSightingSummary,
} from "@/components/shield/types";
import type { AiSummaryEvidence } from "@/lib/core/gemini-analyzer";
import type { Tier1ScanResult } from "@/lib/core/rule-engine";
import type { VerdictLevel } from "@/lib/db/schema";

export const ANALYZE_NDJSON_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Accel-Buffering": "no",
} as const;

export interface AnalyzeStreamTier1Chunk {
  phase: "tier1";
  tier1Verdict: VerdictLevel;
  tier1RiskScore: number;
  preliminary: AnalyzeApiResponse;
}

export interface AnalyzeStreamFinalChunk<
  TFinal extends AnalyzeApiResponse = AnalyzeApiResponse,
> {
  phase: "final";
  tier1Verdict: VerdictLevel;
  tier1RiskScore: number;
  final: TFinal & {
    tier1Verdict: VerdictLevel;
    tier1RiskScore: number;
  };
}

export type AnalyzeStreamChunk =
  | AnalyzeStreamTier1Chunk
  | AnalyzeStreamFinalChunk;

const PRELIMINARY_SIGNAL_LABELS: Record<string, { vi: string; en: string }> = {
  IMPERSONATION_POLICE_VNEID: {
    vi: "Mạo danh Công an / VNeID / Tòa án",
    en: "Police / VNeID / authority impersonation",
  },
  IMPERSONATION_UTILITY_EVN: {
    vi: "Mạo danh Điện lực / Cấp nước thúc đóng tiền",
    en: "Utility / electricity cut-off impersonation",
  },
  FAKE_SHIPPER_FEE: {
    vi: "Giả danh Shipper / lừa hủy thẻ hội viên",
    en: "Fake courier / membership cancellation fee",
  },
  TASK_SCAM_CTV: {
    vi: "Dụ nạp tiền làm nhiệm vụ cộng tác viên",
    en: "CTV task deposit scam",
  },
  FAKE_RECEIPT_FAMILY: {
    vi: "Giả bill chuyển nhầm / người thân gặp sự cố",
    en: "Fake transfer receipt / relative emergency",
  },
  APK_MALWARE_LURE: {
    vi: "Dụ cài tệp .apk hoặc cấp quyền Trợ năng",
    en: "Malicious .apk install / Accessibility lure",
  },
  APK_MALWARE_DOWNLOAD: {
    vi: "Liên kết tải tệp cài đặt .apk rủi ro cao",
    en: "High-risk .apk download link",
  },
  URGENCY_PRESSURE: {
    vi: "Tạo áp lực thời gian hoặc ép giữ bí mật",
    en: "Time urgency or secrecy pressure",
  },
  AMOUNT_MISMATCH_QR_VS_CHECKOUT: {
    vi: "Số tiền trong QR khác số tiền đang thanh toán",
    en: "QR pre-filled amount differs from checkout amount",
  },
  PROMPT_INJECTION_ATTEMPT: {
    vi: "Phát hiện dấu hiệu thao túng chỉ thị hệ thống",
    en: "System instruction manipulation attempt detected",
  },
  NON_VIETQR_URL_PAYLOAD: {
    vi: "Mã QR dẫn tới liên kết web ngoài (không phải VietQR)",
    en: "QR payload opens an external website instead of VietQR",
  },
  NON_NAPAS_EMVCO_QR: {
    vi: "QR chuẩn EMVCo nhưng không phải VietQR liên ngân hàng",
    en: "EMVCo QR that is not an interbank VietQR",
  },
  NON_PAYMENT_QR_PAYLOAD: {
    vi: "Nội dung mã QR không phải mã thanh toán",
    en: "QR content is not a payment code",
  },
  OTP_CREDENTIAL_REQUEST: {
    vi: "Yêu cầu cung cấp mã OTP / PIN / mật khẩu",
    en: "Asks for an OTP / PIN / password",
  },
  INVESTMENT_GUARANTEED_RETURN: {
    vi: "Cam kết lợi nhuận cao, dụ nạp tiền đầu tư",
    en: "Guaranteed high returns investment lure",
  },
  LOAN_ADVANCE_FEE: {
    vi: "Cho vay nhưng đòi nộp phí / cọc trước giải ngân",
    en: "Loan offer demanding an upfront fee or deposit",
  },
  PRIZE_FEE_SCAM: {
    vi: "Báo trúng thưởng nhưng đòi nộp phí / thuế",
    en: "Prize notice demanding a fee or tax",
  },
  MULE_ACCOUNT_RENTAL: {
    vi: "Thuê / mượn tài khoản ngân hàng hưởng hoa hồng",
    en: "Rents or borrows bank accounts for commission",
  },
  IOC_SIGHTED_IN_RISKY_CASES: {
    vi: "Thực thể từng xuất hiện trong các ca cảnh báo gần đây",
    en: "Entity previously sighted in recent high-risk cases",
  },
  REFUND_LURE_WITH_OUTBOUND_QR: {
    vi: "Hứa hoàn tiền/nhận quà nhưng gài mã QR chuyển tiền đi",
    en: "Promises refund/payout while embedding an outbound payment QR",
  },
  INSTITUTION_CLAIM_TO_PERSONAL_QR: {
    vi: "Tự xưng cơ quan/tổ chức nhưng nhận tiền qua VietQR cá nhân",
    en: "Claims institutional authority while using a personal VietQR",
  },
  SEMANTIC_SCAM_SCRIPT_MATCH: {
    vi: "Tương đồng cao với kịch bản lừa đảo đã biết",
    en: "High semantic similarity to known scam script",
  },
};

/** Mirrors the quota-saver short-circuit in `analyzeWithGeminiCircuitBreaker()`. */
function isRuleShortCircuit(
  tier1: Tier1ScanResult,
  hasImage: boolean
): boolean {
  return (
    !hasImage && tier1.matchedRuleIds.length > 0 && tier1.verdict === "BLOCK"
  );
}

function buildPreliminaryCopy(
  tier1: Tier1ScanResult,
  shortCircuited: boolean,
  isPendingImageHold: boolean
): {
  explanationVi: string;
  explanationEn: string;
} {
  if (shortCircuited) {
    return {
      explanationVi:
        "Giao dịch trùng khớp quy tắc chặn đang có hiệu lực từ hệ thống Fraud Ops. Hệ thống đã chặn ngay ở Tầng 1 (< 50ms).",
      explanationEn:
        "This transaction matched an active Fraud Ops blocking rule and was stopped immediately at Tier 1 (< 50ms).",
    };
  }

  if (isPendingImageHold) {
    return {
      explanationVi:
        "Chưa phát hiện mã QR hay liên kết độc hại ở Tầng 1, nhưng cần chờ Gemini AI đọc xong nội dung chữ trong ảnh chụp trước khi xác nhận chuyển tiền.",
      explanationEn:
        "No malicious QR or link was flagged at Tier 1, but please wait for Gemini AI to finish reading the uploaded screenshot before confirming any transfer.",
    };
  }

  switch (tier1.verdict) {
    case "BLOCK":
      return {
        explanationVi:
          "Luật tĩnh Tầng 1 đã phát hiện dấu hiệu rủi ro rất cao. Đang kiểm tra bổ sung ngữ cảnh bằng Gemini AI...",
        explanationEn:
          "Tier 1 static rules flagged high-risk scam indicators. Running deeper Gemini AI context check...",
      };
    case "COOLING_OFF":
      return {
        explanationVi:
          "Luật tĩnh Tầng 1 phát hiện áp lực khẩn cấp hoặc mẫu lừa đảo ngoài ứng dụng. Đang đọc sâu ngữ cảnh bằng Gemini AI...",
        explanationEn:
          "Tier 1 static rules detected urgency pressure or off-app scam cues. Running deeper Gemini AI analysis...",
      };
    case "WARN":
      return {
        explanationVi:
          "Luật tĩnh Tầng 1 ghi nhận tín hiệu cần thận trọng. Đang đối chiếu thêm ngữ cảnh và ảnh chụp bằng Gemini AI...",
        explanationEn:
          "Tier 1 static rules found caution signals. Inspecting message and screenshot context with Gemini AI...",
      };
    case "ALLOW":
      return {
        explanationVi:
          "Luật tĩnh Tầng 1 chưa thấy mã độc, liên kết giả hay QR sai chuẩn. AI đang đọc kỹ ngữ cảnh trò chuyện...",
        explanationEn:
          "Tier 1 static checks passed on QR and links. Gemini AI is now reading full conversation context...",
      };
  }
}

/**
 * Builds an immediate (< 50ms) `AnalyzeApiResponse` snapshot right after Tier 1 + IOC sightings
 * so Surface 1 can render the preliminary verdict card while Gemini runs in Phase 2.
 * Enforces a temporary `WARN (30)` safety hold when an image is uploaded and Tier 1 is `ALLOW`
 * so the user never sees a green "SAFE TO PROCEED" banner before visual OCR completes.
 */
export function buildPreliminaryAnalyzeResponse(params: {
  tier1: Tier1ScanResult;
  locale: "vi" | "en";
  hasImage: boolean;
  rulesUnavailable: boolean;
  iocSightings: IocSightingSummary[];
  latencySoFarMs: number;
  latencyBreakdownSoFar: {
    dbReadMs: number;
    tier1Ms: number;
    reputationMs: number;
  };
}): AnalyzeApiResponse {
  const { tier1, locale } = params;
  const shortCircuited = isRuleShortCircuit(tier1, params.hasImage);
  const isPendingImageHold = params.hasImage && tier1.verdict === "ALLOW";
  const copy = buildPreliminaryCopy(tier1, shortCircuited, isPendingImageHold);

  const signalCodes = tier1.evidenceBundle.heuristicSignals.map((s) => s.code);
  const urlSignals = tier1.evidenceBundle.urls.flatMap((u) => u.signals);
  const uniqueCodes = Array.from(new Set([...signalCodes, ...urlSignals])).slice(
    0,
    5
  );

  let tacticsVi = uniqueCodes.map(
    (code) => PRELIMINARY_SIGNAL_LABELS[code]?.vi ?? code
  );
  let tacticsEn = uniqueCodes.map(
    (code) => PRELIMINARY_SIGNAL_LABELS[code]?.en ?? code
  );

  if (shortCircuited && tacticsVi.length === 0) {
    tacticsVi = ["Trùng quy tắc chặn từ Fraud Ops"];
    tacticsEn = ["Active Fraud Ops blocking rule match"];
  } else if (isPendingImageHold && tacticsVi.length === 0) {
    tacticsVi = ["Đang chờ AI đọc nội dung ảnh chụp"];
    tacticsEn = ["Awaiting AI screenshot inspection"];
  }

  const localizedTactics = locale === "en" ? tacticsEn : tacticsVi;

  const effectiveVerdict: VerdictLevel = isPendingImageHold
    ? "WARN"
    : tier1.verdict;
  const effectiveRiskScore = isPendingImageHold
    ? Math.max(tier1.riskScore, 30)
    : tier1.riskScore;

  const tierUsed = shortCircuited ? "tier1_short_circuit" : "tier1_fallback";
  const fallbackReason = shortCircuited ? "active_rule_short_circuit" : "none";

  const aiSummary: AiSummaryEvidence = {
    explanationVi: copy.explanationVi,
    explanationEn: copy.explanationEn,
    manipulationTactics: localizedTactics,
    manipulationTacticsVi: tacticsVi,
    manipulationTacticsEn: tacticsEn,
    extractedRecipientName: null,
    extractedChatSummaryVi: null,
    extractedChatSummaryEn: null,
    tierUsed,
    modelUsed: null,
    fallbackReason,
  };

  const hasRealSummary =
    tier1.maskedInputSummary.trim().length > 0 &&
    tier1.maskedInputSummary !== "[VIETQR_SCAN]";
  const maskedInputSummary = hasRealSummary
    ? tier1.maskedInputSummary
    : params.hasImage
      ? "[IMAGE_CONTEXT_SCAN]"
      : "[VIETQR_SCAN]";

  return {
    caseId: null,
    persisted: false,
    caseStatus: null,
    rulesUnavailable: params.rulesUnavailable,
    verdict: effectiveVerdict,
    riskScore: effectiveRiskScore,
    fallbackMode: "deterministic_tier1",
    fallbackReason,
    tierUsed,
    modelUsed: null,
    latencyMs: Math.max(1, params.latencySoFarMs),
    latencyBreakdown: {
      ...params.latencyBreakdownSoFar,
      aiMs: 0,
      dbWriteMs: 0,
    },
    iocSightings: params.iocSightings,
    maskedInputSummary,
    explanation: locale === "en" ? copy.explanationEn : copy.explanationVi,
    explanationVi: copy.explanationVi,
    explanationEn: copy.explanationEn,
    manipulationTactics: localizedTactics,
    manipulationTacticsVi: tacticsVi,
    manipulationTacticsEn: tacticsEn,
    extractedRecipientName: null,
    extractedChatSummaryVi: null,
    extractedChatSummaryEn: null,
    reverseQuestions: tier1.reverseQuestions,
    matchedRuleIds: tier1.matchedRuleIds,
    iocs: tier1.iocs,
    evidenceBundle: {
      ...tier1.evidenceBundle,
      aiSummary,
    },
    tier1Verdict: tier1.verdict,
    tier1RiskScore: tier1.riskScore,
  };
}

export type CreateAnalyzeStreamParams<
  TFinal extends AnalyzeApiResponse = AnalyzeApiResponse,
> =
  | {
      tier1Verdict: VerdictLevel;
      tier1RiskScore: number;
      preliminary: AnalyzeApiResponse;
      hasImage?: boolean;
      computeFinal: () => Promise<TFinal>;
    }
  | {
      tier1: Tier1ScanResult;
      locale: "vi" | "en";
      hasImage: boolean;
      rulesUnavailable: boolean;
      iocSightings: IocSightingSummary[];
      latencySoFarMs: number;
      latencyBreakdownSoFar: {
        dbReadMs: number;
        tier1Ms: number;
        reputationMs: number;
      };
      computeFinal: () => Promise<TFinal>;
    };

/**
 * Emits a 2-line NDJSON HTTP 200 stream:
 * - Line 1 (`phase: "tier1"`): flushed immediately after deterministic Tier 1 + IOC sightings.
 * - Line 2 (`phase: "final"`): flushed after Gemini multimodal analysis + DB persistence complete.
 */
export function createAnalyzeStreamResponse<
  TFinal extends AnalyzeApiResponse = AnalyzeApiResponse,
>(params: CreateAnalyzeStreamParams<TFinal>): Response {
  const tier1Verdict =
    "tier1" in params ? params.tier1.verdict : params.tier1Verdict;
  const tier1RiskScore =
    "tier1" in params ? params.tier1.riskScore : params.tier1RiskScore;
  const locale: "vi" | "en" = "locale" in params ? params.locale : "vi";
  const hasImage = Boolean(params.hasImage);
  const preliminary: AnalyzeApiResponse =
    "tier1" in params
      ? buildPreliminaryAnalyzeResponse(params)
      : {
          ...params.preliminary,
          tier1Verdict,
          tier1RiskScore,
        };

  const encoder = new TextEncoder();
  let cancelled = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const safeEnqueue = (chunkText: string) => {
        if (cancelled || controller.desiredSize === null) return;
        try {
          controller.enqueue(encoder.encode(chunkText));
        } catch {
          cancelled = true;
        }
      };

      const safeClose = () => {
        if (cancelled || controller.desiredSize === null) return;
        try {
          controller.close();
        } catch {
          cancelled = true;
        }
      };

      const line1: AnalyzeStreamTier1Chunk = {
        phase: "tier1",
        tier1Verdict,
        tier1RiskScore,
        preliminary,
      };
      safeEnqueue(`${JSON.stringify(line1)}\n`);

      try {
        const computed = await params.computeFinal();
        const finalPayload = {
          ...computed,
          tier1Verdict,
          tier1RiskScore,
        };
        const line2: AnalyzeStreamFinalChunk<TFinal> = {
          phase: "final",
          tier1Verdict,
          tier1RiskScore,
          final: finalPayload,
        };
        safeEnqueue(`${JSON.stringify(line2)}\n`);
      } catch {
        const enforceImageFloor =
          (hasImage || preliminary.maskedInputSummary === "[IMAGE_CONTEXT_SCAN]") &&
          preliminary.verdict === "ALLOW";
        const fallbackExplanationVi = enforceImageFloor
          ? "AI thị giác đang gián đoạn tạm thời nên chưa đọc được nội dung chữ trong ảnh chụp. Vui lòng tự kiểm tra kỹ ngữ cảnh ảnh và người nhận trước khi chuyển."
          : preliminary.explanationVi;
        const fallbackExplanationEn = enforceImageFloor
          ? "Visual AI is temporarily unavailable, so text inside the uploaded screenshot could not be read. Verify screenshot context and recipient details manually before transferring."
          : preliminary.explanationEn;

        const fallbackFinal = {
          ...(preliminary as TFinal),
          verdict: enforceImageFloor ? ("WARN" as const) : preliminary.verdict,
          riskScore: enforceImageFloor
            ? Math.max(preliminary.riskScore, 30)
            : preliminary.riskScore,
          fallbackReason: "provider_error" as const,
          explanationVi: fallbackExplanationVi,
          explanationEn: fallbackExplanationEn,
          explanation:
            locale === "en" ? fallbackExplanationEn : fallbackExplanationVi,
          tier1Verdict,
          tier1RiskScore,
        };
        const fallbackLine2: AnalyzeStreamFinalChunk<TFinal> = {
          phase: "final",
          tier1Verdict,
          tier1RiskScore,
          final: fallbackFinal,
        };
        safeEnqueue(`${JSON.stringify(fallbackLine2)}\n`);
      } finally {
        safeClose();
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: ANALYZE_NDJSON_HEADERS,
  });
}
