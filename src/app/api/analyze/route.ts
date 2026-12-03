import { NextResponse } from "next/server";
import { z } from "zod";
import { createAnalyzeStreamResponse } from "@/lib/core/analyze-stream-encoder";
import { analyzeWithGeminiCircuitBreaker } from "@/lib/core/gemini-analyzer";
import { maskPersonName, maskPiiText } from "@/lib/core/prompt-guard";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import {
  applyIocReputation,
  evaluateTier1Scan,
  isEligibleReputationIoc,
  type ActiveFraudRule,
} from "@/lib/core/rule-engine";
import {
  matchSemanticScamScript,
  SEMANTIC_SIMILARITY_FLOOR,
} from "@/lib/core/semantic-matcher";
import { MAX_VIETQR_PAYLOAD_LENGTH } from "@/lib/core/vietqr";
import {
  getActiveFraudRules,
  getIocSightings,
  persistScanCaseWithIocs,
} from "@/lib/db/queries";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const MAX_IMAGE_BASE64_CHARS = 850_000; // ~622KB binary ceiling
const BASE64_REGEX = /^[A-Za-z0-9+/]*={0,2}$/;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const MAX_MASKED_SUMMARY_CHARS = 1_500;

function sanitizeUrlForPersistence(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("intent:") ||
    lower.startsWith("file:")
  ) {
    return (trimmed.split(/[?#]/)[0] ?? trimmed).slice(0, 500);
  }
  try {
    const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.origin && parsed.origin !== "null") {
      return `${parsed.origin}${parsed.pathname}`.slice(0, 500);
    }
  } catch {
    // Fallback for malformed URLs
  }
  return (trimmed.split(/[?#]/)[0] ?? trimmed).slice(0, 500);
}

const AnalyzeRequestSchema = z.object({
  rawQrPayload: z.string().max(MAX_VIETQR_PAYLOAD_LENGTH).optional(),
  text: z.string().max(10_000).optional(),
  urls: z.array(z.string().max(2048)).max(10).optional(),
  amountVnd: z.number().finite().nonnegative().max(100_000_000_000).optional(),
  imageBase64: z.string().min(1).max(MAX_IMAGE_BASE64_CHARS).optional(),
  imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
  locale: z.enum(["vi", "en"]).default("vi"),
});

function stripDataUriPrefix(rawBase64: string): string {
  const trimmed = rawBase64.trim();
  const match = /^data:[^;]+;base64,(.+)$/i.exec(trimmed);
  return match?.[1] ? match[1].trim() : trimmed;
}

function matchesImageMagicBytes(
  base64: string,
  mimeType: "image/jpeg" | "image/png" | "image/webp"
): boolean {
  if (!BASE64_REGEX.test(base64) || base64.length < 16) {
    return false;
  }

  const head = Buffer.from(base64.slice(0, 24), "base64");
  if (mimeType === "image/jpeg") {
    return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  }

  if (mimeType === "image/png") {
    return (
      head.length >= 8 &&
      head[0] === 0x89 &&
      head[1] === 0x50 &&
      head[2] === 0x4e &&
      head[3] === 0x47 &&
      head[4] === 0x0d &&
      head[5] === 0x0a &&
      head[6] === 0x1a &&
      head[7] === 0x0a
    );
  }

  // WebP: "RIFF" + 4 bytes size + "WEBP"
  return (
    head.length >= 12 &&
    head.subarray(0, 4).toString("ascii") === "RIFF" &&
    head.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  const clientIp = extractClientIp(request);
  const rate = checkRateLimit(`analyze:${clientIp}`, {
    limit: 15,
    windowMs: 60_000,
  });

  if (!rate.allowed) {
    return NextResponse.json(
      { error: "RATE_LIMIT_EXCEEDED" },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rate.retryAfterSec),
        },
      }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (
    rawBody !== null &&
    typeof rawBody === "object" &&
    "imageBase64" in rawBody &&
    typeof (rawBody as Record<string, unknown>).imageBase64 === "string"
  ) {
    const cleanBase64 = stripDataUriPrefix(
      (rawBody as Record<string, unknown>).imageBase64 as string
    );
    if (cleanBase64.length > MAX_IMAGE_BASE64_CHARS) {
      return NextResponse.json(
        {
          error: "IMAGE_TOO_LARGE",
          maxBase64Chars: MAX_IMAGE_BASE64_CHARS,
        },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }
    (rawBody as Record<string, unknown>).imageBase64 = cleanBase64;
  }

  const parsed = AnalyzeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "INVALID_INPUT",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          code: issue.code,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const input = parsed.data;
  const hasQr = Boolean(input.rawQrPayload?.trim());
  const hasText = Boolean(input.text?.trim());
  const hasUrls = Boolean(input.urls && input.urls.some((u) => u.trim()));
  const hasImage = Boolean(input.imageBase64);

  if (!hasQr && !hasText && !hasUrls && !hasImage) {
    return NextResponse.json(
      { error: "EMPTY_SCAN_INPUT" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let validatedImage:
    | {
        base64: string;
        mimeType: "image/jpeg" | "image/png" | "image/webp";
      }
    | undefined;

  if (input.imageBase64) {
    if (!input.imageMimeType) {
      return NextResponse.json(
        { error: "MISSING_IMAGE_MIME_TYPE" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!matchesImageMagicBytes(input.imageBase64, input.imageMimeType)) {
      return NextResponse.json(
        { error: "IMAGE_MAGIC_BYTES_MISMATCH" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    validatedImage = {
      base64: input.imageBase64,
      mimeType: input.imageMimeType,
    };
  }

  // Zero Server-RAM Cache: always query active rules fresh from Postgres
  const dbReadStartedAt = performance.now();
  let activeRules: ActiveFraudRule[] = [];
  let rulesUnavailable = false;
  try {
    activeRules = await getActiveFraudRules();
  } catch {
    activeRules = [];
    rulesUnavailable = true;
  }
  const dbReadMs = Math.max(0, Math.round(performance.now() - dbReadStartedAt));

  const tier1StartedAt = performance.now();
  let tier1: ReturnType<typeof evaluateTier1Scan>;
  try {
    tier1 = evaluateTier1Scan({
      rawQrPayload: input.rawQrPayload,
      text: input.text,
      urls: input.urls,
      amountVnd: input.amountVnd,
      activeRules,
      locale: input.locale,
    });
  } catch {
    return NextResponse.json(
      { error: "SERVICE_MISCONFIGURED" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
  const tier1Ms = Math.max(0, Math.round(performance.now() - tier1StartedAt));

  // Launch semantic embedding immediately in parallel with DB reputation lookup,
  // without blocking Phase 1 (?stream=1 Line 1) on network embedding latency.
  const isActiveBlockShortCircuit =
    !validatedImage &&
    tier1.matchedRuleIds.length > 0 &&
    tier1.verdict === "BLOCK";

  const semanticStartedAt = performance.now();
  let measuredEmbeddingMs = 0;
  const semanticPromise = isActiveBlockShortCircuit
    ? Promise.resolve(null)
    : (async () => {
        try {
          return await matchSemanticScamScript({ rawText: input.text });
        } catch {
          return null;
        } finally {
          measuredEmbeddingMs = Math.max(
            0,
            Math.round(performance.now() - semanticStartedAt)
          );
        }
      })();

  // Cross-case IOC reputation lookup BEFORE Phase 1 stream flush & Gemini (never self-counts current scan)
  const reputationStartedAt = performance.now();
  let iocSightings: Array<{
    entityType: "bank_account" | "phone" | "domain";
    entityDisplay: string;
    sightingCount: number;
    lastSeenAt: string;
  }> = [];
  try {
    const rawSightings = await getIocSightings(tier1.iocs, { windowDays: 30 });
    const eligibleSightings = rawSightings.filter(
      (item) =>
        isEligibleReputationIoc(item) &&
        Number.isFinite(item.sightingCount) &&
        Math.floor(item.sightingCount) >= 1
    );
    if (eligibleSightings.length > 0) {
      tier1 = applyIocReputation(tier1, eligibleSightings);
      iocSightings = eligibleSightings.slice(0, 5).map((item) => {
        const parsedDate =
          item.lastSeenAt instanceof Date
            ? item.lastSeenAt
            : new Date(item.lastSeenAt);
        const safeIso = Number.isNaN(parsedDate.getTime())
          ? new Date(0).toISOString()
          : parsedDate.toISOString();
        return {
          entityType: item.entityType,
          entityDisplay: maskPiiText(item.entityDisplay.trim()),
          sightingCount: Math.floor(item.sightingCount),
          lastSeenAt: safeIso,
        };
      });
    }
  } catch {
    // Fail-open: DB error or missing configuration must never break HTTP 200
    iocSightings = [];
  }
  const reputationMs = Math.max(
    0,
    Math.round(performance.now() - reputationStartedAt)
  );

  const tier1BaselineVerdict = tier1.verdict;
  const tier1BaselineRiskScore = tier1.riskScore;

  const finalizeAnalyzePayload = async () => {
    // RAG Advisory architecture (v2): the Monotonic Safety Floor only covers Tier 1 Deterministic +
    // IOC Reputation. Semantic matches are passed to Gemini as hints and never merged into the floor.
    const effectiveTier1 = tier1;
    let embeddingMs = 0;
    let matchedSimilarScripts: Array<{
      id: string;
      group: string;
      snippet: string;
      similarity: number;
    }> = [];
    let semanticVector256: number[] | null = null;

    const semanticResult = await semanticPromise;
    if (semanticResult) {
      try {
        embeddingMs =
          Number.isFinite(semanticResult.embeddingMs) &&
          semanticResult.embeddingMs >= 0
            ? Math.round(semanticResult.embeddingMs)
            : measuredEmbeddingMs;
        if (
          Array.isArray(semanticResult.compactVector256) &&
          semanticResult.compactVector256.length > 0
        ) {
          semanticVector256 = semanticResult.compactVector256;
        }
        matchedSimilarScripts = semanticResult.matches
          .filter((item) => item.similarity > SEMANTIC_SIMILARITY_FLOOR)
          .slice(0, 3)
          .map((item) => ({
            id: item.id,
            group: item.group,
            snippet: maskPiiText(item.snippet),
            similarity: item.similarity,
          }));
      } catch {
        // Fail-open: embedding error must never break HTTP 200
        matchedSimilarScripts = [];
        semanticVector256 = null;
      }
    } else {
      embeddingMs = measuredEmbeddingMs;
    }

    const aiStartedAt = performance.now();
    const merged = await analyzeWithGeminiCircuitBreaker({
      tier1: effectiveTier1,
      rawText: input.text,
      amountVnd: input.amountVnd,
      image: validatedImage,
      locale: input.locale,
      similarScripts: matchedSimilarScripts,
    });
    const aiMs = Math.max(0, Math.round(performance.now() - aiStartedAt));
    // Never show the "similar scam script" card on a green ALLOW result.
    const similarScripts = merged.verdict === "ALLOW" ? [] : matchedSimilarScripts;

    const ocrSummaryVi = merged.extractedChatSummaryVi?.trim() ?? "";
    const hasRealTier1Summary =
      effectiveTier1.maskedInputSummary.trim().length > 0 &&
      effectiveTier1.maskedInputSummary !== "[VIETQR_SCAN]";

    const rawMaskedSummary = hasRealTier1Summary
      ? effectiveTier1.maskedInputSummary
      : validatedImage
        ? ocrSummaryVi
          ? maskPiiText(`[OCR] ${ocrSummaryVi}`)
          : "[IMAGE_CONTEXT_SCAN]"
        : "[VIETQR_SCAN]";
    const maskedInputSummary = rawMaskedSummary.slice(0, MAX_MASKED_SUMMARY_CHARS);

    // Persisted copy only: names are masked for Surface 2; the response below keeps full names so the
    // person scanning can still verify the recipient on screen.
    const persistedEvidenceBundle = {
      ...merged.evidenceBundle,
      ...(semanticVector256 ? { semanticVector256 } : {}),
      vietqr: merged.evidenceBundle.vietqr
        ? {
            ...merged.evidenceBundle.vietqr,
            merchantName: maskPersonName(merged.evidenceBundle.vietqr.merchantName),
          }
        : null,
      aiSummary: {
        ...merged.evidenceBundle.aiSummary,
        extractedRecipientName: maskPersonName(
          merged.evidenceBundle.aiSummary.extractedRecipientName
        ),
      },
      urls: merged.evidenceBundle.urls.map((item) => ({
        ...item,
        rawUrl: sanitizeUrlForPersistence(item.rawUrl),
      })),
    };

    let caseId: string | null = null;
    let persisted = false;
    let caseStatus: "open" | "escalated" | "resolved" | null = null;

    const dbWriteStartedAt = performance.now();
    try {
      const saved = await persistScanCaseWithIocs({
        maskedInputSummary,
        riskScore: merged.riskScore,
        verdict: merged.verdict,
        fallbackMode: merged.fallbackMode,
        evidenceBundle: persistedEvidenceBundle,
        iocs: merged.iocs,
        status: "open",
      });
      caseId = saved.caseId;
      caseStatus = saved.status;
      persisted = true;
    } catch {
      caseId = null;
      caseStatus = null;
      persisted = false;
    }
    const dbWriteMs = Math.max(
      0,
      Math.round(performance.now() - dbWriteStartedAt)
    );

    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    const latencyBreakdown = {
      dbReadMs,
      tier1Ms,
      reputationMs,
      embeddingMs,
      aiMs,
      dbWriteMs,
    };

    return {
      caseId,
      persisted,
      caseStatus,
      rulesUnavailable,
      verdict: merged.verdict,
      riskScore: merged.riskScore,
      fallbackMode: merged.fallbackMode,
      fallbackReason: merged.fallbackReason,
      tierUsed: merged.tierUsed,
      modelUsed: merged.modelUsed,
      latencyMs,
      latencyBreakdown,
      iocSightings,
      similarScripts,
      maskedInputSummary,
      explanation: merged.explanation,
      explanationVi: merged.explanationVi,
      explanationEn: merged.explanationEn,
      manipulationTactics: merged.manipulationTactics,
      manipulationTacticsVi: merged.manipulationTacticsVi,
      manipulationTacticsEn: merged.manipulationTacticsEn,
      extractedRecipientName: merged.extractedRecipientName,
      extractedChatSummaryVi: merged.extractedChatSummaryVi,
      extractedChatSummaryEn: merged.extractedChatSummaryEn,
      reverseQuestions: merged.reverseQuestions,
      matchedRuleIds: effectiveTier1.matchedRuleIds,
      iocs: merged.iocs,
      evidenceBundle: merged.evidenceBundle,
      tier1Verdict: tier1BaselineVerdict,
      tier1RiskScore: tier1BaselineRiskScore,
    };
  };

  if (new URL(request.url).searchParams.get("stream") === "1") {
    return createAnalyzeStreamResponse({
      tier1,
      locale: input.locale,
      hasImage,
      rulesUnavailable,
      iocSightings,
      latencySoFarMs: Math.max(1, Math.round(performance.now() - startedAt)),
      latencyBreakdownSoFar: { dbReadMs, tier1Ms, reputationMs },
      computeFinal: finalizeAnalyzePayload,
    });
  }

  return NextResponse.json(await finalizeAnalyzePayload(), {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
