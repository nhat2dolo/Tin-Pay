import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeWithGeminiCircuitBreaker } from "@/lib/core/gemini-analyzer";
import { maskPiiText } from "@/lib/core/prompt-guard";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import {
  evaluateTier1Scan,
  type ActiveFraudRule,
} from "@/lib/core/rule-engine";
import { MAX_VIETQR_PAYLOAD_LENGTH } from "@/lib/core/vietqr";
import {
  getActiveFraudRules,
  persistScanCaseWithIocs,
} from "@/lib/db/queries";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const MAX_IMAGE_BASE64_CHARS = 850_000; // ~622KB binary ceiling
const BASE64_REGEX = /^[A-Za-z0-9+/]*={0,2}$/;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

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
  let activeRules: ActiveFraudRule[] = [];
  try {
    activeRules = await getActiveFraudRules();
  } catch {
    activeRules = [];
  }

  const tier1 = evaluateTier1Scan({
    rawQrPayload: input.rawQrPayload,
    text: input.text,
    urls: input.urls,
    amountVnd: input.amountVnd,
    activeRules,
    locale: input.locale,
  });

  const merged = await analyzeWithGeminiCircuitBreaker({
    tier1,
    rawText: input.text,
    amountVnd: input.amountVnd,
    image: validatedImage,
    locale: input.locale,
  });

  const ocrSummaryVi = merged.extractedChatSummaryVi?.trim() ?? "";
  const hasRealTier1Summary =
    tier1.maskedInputSummary.trim().length > 0 &&
    tier1.maskedInputSummary !== "[VIETQR_SCAN]";

  const maskedInputSummary = hasRealTier1Summary
    ? tier1.maskedInputSummary
    : validatedImage
      ? ocrSummaryVi
        ? maskPiiText(`[OCR] ${ocrSummaryVi}`)
        : "[IMAGE_CONTEXT_SCAN]"
      : "[VIETQR_SCAN]";

  let caseId: string | null = null;
  let persisted = false;
  let caseStatus: "open" | "escalated" | "resolved" | null = null;

  try {
    const saved = await persistScanCaseWithIocs({
      maskedInputSummary,
      riskScore: merged.riskScore,
      verdict: merged.verdict,
      fallbackMode: merged.fallbackMode,
      evidenceBundle: merged.evidenceBundle,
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

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

  return NextResponse.json(
    {
      caseId,
      persisted,
      caseStatus,
      verdict: merged.verdict,
      riskScore: merged.riskScore,
      fallbackMode: merged.fallbackMode,
      fallbackReason: merged.fallbackReason,
      tierUsed: merged.tierUsed,
      modelUsed: merged.modelUsed,
      latencyMs,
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
      matchedRuleIds: tier1.matchedRuleIds,
      iocs: merged.iocs,
      evidenceBundle: merged.evidenceBundle,
    },
    {
      status: 200,
      headers: NO_STORE_HEADERS,
    }
  );
}
