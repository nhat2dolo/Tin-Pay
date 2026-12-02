import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeWithGeminiCircuitBreaker } from "@/lib/core/gemini-analyzer";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import {
  evaluateTier1Scan,
  type ActiveFraudRule,
  type Tier1ScanResult,
} from "@/lib/core/rule-engine";
import {
  MAX_VIETQR_PAYLOAD_LENGTH,
  parseVietQr,
  type WalletProvider,
} from "@/lib/core/vietqr";
import { getActiveFraudRules } from "@/lib/db/queries";
import type { FallbackMode, VerdictLevel } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const PartnerCheckRequestSchema = z.object({
  rawQrPayload: z.string().max(MAX_VIETQR_PAYLOAD_LENGTH).optional(),
  text: z.string().max(10_000).optional(),
  urls: z.array(z.string().max(2048)).max(10).optional(),
  amountVnd: z.number().finite().nonnegative().max(100_000_000_000).optional(),
  locale: z.enum(["vi", "en"]).default("vi"),
  // false (default): Tier 1 deterministic only (ultra-fast). true: also run the Gemini circuit breaker.
  includeAi: z.boolean().default(false),
});

function jsonError(
  error: string,
  status: number,
  extraHeaders: Record<string, string> = {}
) {
  return NextResponse.json(
    { error },
    { status, headers: { ...NO_STORE_HEADERS, ...extraHeaders } }
  );
}

/**
 * Constant-time API key comparison: both values are hashed with SHA-256 first so
 * `timingSafeEqual` always compares equal-length buffers and never leaks key length.
 */
function isValidApiKey(provided: string | null, expected: string): boolean {
  if (!provided) {
    return false;
  }
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

function collectSignalCodes(tier1: Tier1ScanResult): string[] {
  const codes = new Set<string>();
  for (const signal of tier1.evidenceBundle.heuristicSignals) {
    codes.add(signal.code);
  }
  for (const url of tier1.evidenceBundle.urls) {
    for (const code of url.signals) {
      codes.add(code);
    }
  }
  return Array.from(codes);
}

function resolveWalletProvider(rawQrPayload: string | undefined): WalletProvider | null {
  const trimmed = rawQrPayload?.trim();
  return trimmed ? parseVietQr(trimmed).walletProvider : null;
}

/** Masked VietQR summary only: never returns the raw account number, merchant name or HMAC keys. */
function buildVietQrSummary(tier1: Tier1ScanResult) {
  const qr = tier1.evidenceBundle.vietqr;
  if (!qr) {
    return null;
  }
  return {
    isValid: qr.isValid,
    crcValid: qr.crcValid,
    errorCode: qr.errorCode,
    bankBin: qr.bankBin,
    bankShortName: qr.bankShortName,
    bankName: qr.bankName,
    accountDisplayMasked: qr.accountDisplayMasked,
    amountVnd: qr.amountVnd,
    isDynamic: qr.isDynamic,
    serviceCode: qr.serviceCode,
    warnings: qr.warnings,
  };
}

/**
 * Stateless Partner API: `POST /api/v1/check`.
 * Auth via `x-api-key` (fail-closed when `PARTNER_API_KEY` is unset). Scans are never persisted.
 */
export async function POST(request: Request) {
  const startedAt = performance.now();

  let partnerApiKey: string | undefined;
  try {
    partnerApiKey = getServerEnv().PARTNER_API_KEY;
  } catch {
    return jsonError("SERVICE_MISCONFIGURED", 503);
  }

  if (!partnerApiKey) {
    return jsonError("PARTNER_API_UNCONFIGURED", 503);
  }

  // Rate limit runs before the key comparison so failed-auth attempts are throttled as well.
  const clientIp = extractClientIp(request);
  const rate = checkRateLimit(`partner-v1:${clientIp}`, {
    limit: 30,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return jsonError("RATE_LIMIT_EXCEEDED", 429, {
      "Retry-After": String(rate.retryAfterSec),
    });
  }

  if (!isValidApiKey(request.headers.get("x-api-key"), partnerApiKey)) {
    return jsonError("UNAUTHORIZED", 401);
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", 400);
  }

  const parsed = PartnerCheckRequestSchema.safeParse(rawBody);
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
  const hasUrls = Boolean(input.urls?.some((url) => url.trim()));
  if (!hasQr && !hasText && !hasUrls) {
    return jsonError("EMPTY_SCAN_INPUT", 400);
  }

  // Zero Server-RAM Cache: always query active rules fresh from Postgres.
  let activeRules: ActiveFraudRule[] = [];
  let rulesUnavailable = false;
  try {
    activeRules = await getActiveFraudRules();
  } catch {
    activeRules = [];
    rulesUnavailable = true;
  }

  let tier1: Tier1ScanResult;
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
    return jsonError("SERVICE_MISCONFIGURED", 503);
  }

  let verdict: VerdictLevel = tier1.verdict;
  let riskScore = tier1.riskScore;
  let fallbackMode: FallbackMode = tier1.fallbackMode;
  let reverseQuestions: string[] = tier1.reverseQuestions;

  if (input.includeAi === true) {
    const merged = await analyzeWithGeminiCircuitBreaker({
      tier1,
      rawText: input.text,
      amountVnd: input.amountVnd,
      locale: input.locale,
    });
    verdict = merged.verdict;
    riskScore = merged.riskScore;
    fallbackMode = merged.fallbackMode;
    reverseQuestions = merged.reverseQuestions;
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

  return NextResponse.json(
    {
      verdict,
      riskScore,
      signals: collectSignalCodes(tier1),
      walletProvider: resolveWalletProvider(input.rawQrPayload),
      vietqrSummary: buildVietQrSummary(tier1),
      matchedRuleIds: tier1.matchedRuleIds,
      latencyMs,
      fallbackMode,
      reverseQuestions,
      rulesUnavailable,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
