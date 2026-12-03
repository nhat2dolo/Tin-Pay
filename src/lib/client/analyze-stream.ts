import type { AnalyzeApiResponse } from "@/components/shield/types";
import type {
  AnalyzeStreamChunk,
  AnalyzeStreamFinalChunk,
  AnalyzeStreamTier1Chunk,
} from "@/lib/core/analyze-stream-encoder";

export const SLOW_AI_THRESHOLD_MS = 6_000;

export interface AnalyzeScanPayload {
  rawQrPayload?: string;
  text?: string;
  urls?: string[];
  amountVnd?: number;
  imageBase64?: string;
  imageMimeType?: "image/jpeg" | "image/png" | "image/webp";
  locale: "vi" | "en";
}

export interface ProgressiveScanOptions {
  onTier1?: (chunk: AnalyzeStreamTier1Chunk) => void;
  onFinal?: (chunk: AnalyzeStreamFinalChunk) => void;
  onSlowAi?: () => void;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  endpoint?: string;
  slowThresholdMs?: number;
}

export type ProgressiveScanResult =
  | {
      ok: true;
      data: AnalyzeApiResponse;
    }
  | {
      ok: false;
      status: number;
      retryAfterSec: number | null;
      errorCode: string | null;
    };

function parseRetryAfterSeconds(raw: string | null): number | null {
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

/**
 * Calls `POST /api/analyze?stream=1` and progressively decodes 2-phase NDJSON chunks:
 * - Safely reassembles UTF-8 sequences and JSON lines split arbitrarily across TCP/HTTP chunks.
 * - Triggers `onSlowAi()` if `final` has not arrived within `6_000ms`.
 * - Automatically falls back to standard `response.json()` when `Content-Type` is not `application/x-ndjson`.
 */
export async function scanWithProgressiveStream(
  payload: AnalyzeScanPayload,
  options: ProgressiveScanOptions = {}
): Promise<ProgressiveScanResult> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const endpoint = options.endpoint ?? "/api/analyze?stream=1";
  const slowMs = options.slowThresholdMs ?? SLOW_AI_THRESHOLD_MS;

  const response = await fetchFn(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: options.signal,
  });

  if (!response.ok) {
    let errorCode: string | null = null;
    try {
      const errBody = (await response.json()) as { error?: unknown };
      if (typeof errBody?.error === "string") {
        errorCode = errBody.error;
      }
    } catch {
      errorCode = null;
    }

    return {
      ok: false,
      status: response.status,
      retryAfterSec: parseRetryAfterSeconds(
        response.headers.get("retry-after")
      ),
      errorCode,
    };
  }

  const contentType = (
    response.headers.get("content-type") ?? ""
  ).toLowerCase();

  // Graceful fallback when server/proxy returns standard application/json
  if (!contentType.includes("application/x-ndjson") || !response.body) {
    const jsonData = (await response.json()) as AnalyzeApiResponse;
    const normalizedFinal: AnalyzeApiResponse & {
      tier1Verdict: AnalyzeApiResponse["verdict"];
      tier1RiskScore: number;
    } = {
      ...jsonData,
      tier1Verdict: jsonData.tier1Verdict ?? jsonData.verdict,
      tier1RiskScore: jsonData.tier1RiskScore ?? jsonData.riskScore,
    };
    options.onFinal?.({
      phase: "final",
      tier1Verdict: normalizedFinal.tier1Verdict,
      tier1RiskScore: normalizedFinal.tier1RiskScore,
      final: normalizedFinal,
    });
    return {
      ok: true,
      data: normalizedFinal,
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");

  let buffer = "";
  let preliminaryData: AnalyzeApiResponse | null = null;
  let finalData: AnalyzeApiResponse | null = null;
  let finalReceived = false;
  let streamDone = false;

  const slowTimer = setTimeout(() => {
    if (!finalReceived) {
      options.onSlowAi?.();
    }
  }, slowMs);

  const handleParsedLine = (line: string) => {
    const parsed = JSON.parse(line) as AnalyzeStreamChunk;
    if (parsed.phase === "tier1") {
      const enrichedPreliminary: AnalyzeApiResponse = {
        ...parsed.preliminary,
        tier1Verdict: parsed.tier1Verdict,
        tier1RiskScore: parsed.tier1RiskScore,
      };
      preliminaryData = enrichedPreliminary;
      options.onTier1?.({
        ...parsed,
        preliminary: enrichedPreliminary,
      });
    } else if (parsed.phase === "final") {
      finalReceived = true;
      clearTimeout(slowTimer);
      const enrichedFinal = {
        ...parsed.final,
        tier1Verdict: parsed.final.tier1Verdict ?? parsed.tier1Verdict,
        tier1RiskScore: parsed.final.tier1RiskScore ?? parsed.tier1RiskScore,
      };
      finalData = enrichedFinal;
      options.onFinal?.({
        ...parsed,
        final: enrichedFinal,
      });
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        streamDone = true;
        buffer += decoder.decode();
        break;
      }
      if (value) {
        buffer += decoder.decode(value, { stream: true });
      }

      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex !== -1) {
        const rawLine = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);
        if (rawLine.length > 0) {
          handleParsedLine(rawLine);
        }
        newlineIndex = buffer.indexOf("\n");
      }
    }

    const trailing = buffer.trim();
    if (trailing.length > 0) {
      handleParsedLine(trailing);
    }

    const finalSnapshot = finalData as AnalyzeApiResponse | null;
    if (finalSnapshot) {
      return { ok: true, data: finalSnapshot };
    }
    const prelimSnapshot = preliminaryData as AnalyzeApiResponse | null;
    if (prelimSnapshot) {
      const hasUninspectedImage =
        Boolean(payload.imageBase64) ||
        prelimSnapshot.maskedInputSummary === "[IMAGE_CONTEXT_SCAN]";
      const floorToWarn =
        hasUninspectedImage && prelimSnapshot.verdict === "ALLOW";
      const recoveredExplanationVi = hasUninspectedImage
        ? "Kết nối đọc ảnh bị ngắt giữa chừng nên chỉ có kết quả Luật tĩnh Tầng 1. Hãy tự kiểm tra kỹ ảnh chụp và người nhận trước khi chuyển tiền."
        : "Kết nối phân tích AI bị ngắt sớm; hệ thống giữ nguyên kết quả bảo vệ từ Luật tĩnh Tầng 1.";
      const recoveredExplanationEn = hasUninspectedImage
        ? "The screenshot analysis stream ended early, leaving only Tier 1 static checks. Verify screenshot details and recipient independently before paying."
        : "The AI stream ended early; preserving the protective result from Tier 1 static rules.";

      return {
        ok: true,
        data: {
          ...prelimSnapshot,
          verdict: floorToWarn ? "WARN" : prelimSnapshot.verdict,
          riskScore: floorToWarn
            ? Math.max(prelimSnapshot.riskScore, 30)
            : prelimSnapshot.riskScore,
          fallbackReason:
            prelimSnapshot.tierUsed === "tier1_short_circuit"
              ? prelimSnapshot.fallbackReason
              : "provider_error",
          explanationVi: recoveredExplanationVi,
          explanationEn: recoveredExplanationEn,
          explanation:
            payload.locale === "en"
              ? recoveredExplanationEn
              : recoveredExplanationVi,
        },
      };
    }

    throw new Error("EMPTY_ANALYZE_STREAM");
  } finally {
    clearTimeout(slowTimer);
    if (!streamDone) {
      await reader.cancel().catch(() => {});
    }
    reader.releaseLock();
  }
}
