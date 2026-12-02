import { NextResponse } from "next/server";
import { z } from "zod";
import { runHistoricalBacktest } from "@/lib/core/backtest";
import {
  getOpsSessionFromRequest,
  isTrustedOrigin,
} from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { checkRuleSafety } from "@/lib/core/rule-safety";
import { validateRulePatternValue } from "@/lib/core/rule-proposer";
import {
  approveFraudRule,
  getActiveFraudRules,
  getHistoricalTransactionsForBacktest,
} from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const ApproveRuleRequestSchema = z.object({
  ruleId: z.string().regex(UUID_REGEX).optional(),
  name: z.string().trim().min(3).max(160),
  patternType: z.enum([
    "bank_account_hmac",
    "bank_bin",
    "domain",
    "domain_keyword",
    "phone_hmac",
    "scam_pattern",
    "qr_purpose_keyword",
  ]),
  patternValue: z.string().trim().min(1).max(256),
  action: z.enum(["WARN", "COOLING_OFF", "BLOCK"]),
  sourceCaseId: z.string().regex(UUID_REGEX).nullable().optional(),
  confirmHighFalsePositive: z.boolean().optional(),
});

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json(
      { error: "INVALID_ORIGIN" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const session = getOpsSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { error: "UNAUTHORIZED" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const clientIp = extractClientIp(request);
  const rate = checkRateLimit(`ws-approve:${clientIp}`, {
    limit: 20,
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

  const parsed = ApproveRuleRequestSchema.safeParse(rawBody);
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
  const validated = validateRulePatternValue(
    input.patternType,
    input.patternValue
  );
  if (!validated.ok) {
    return NextResponse.json(
      { error: validated.errorCode },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // Structural safety rails: the historical corpus is small, so a low sampled FPR is not proof of safety.
  const safety = checkRuleSafety({
    patternType: input.patternType,
    patternValue: validated.normalizedValue,
    action: input.action,
  });
  if (!safety.ok) {
    return NextResponse.json(
      {
        error: safety.errorCode,
        ...(safety.maxAction ? { maxAction: safety.maxAction } : {}),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    // Always re-run Historical Backtest server-side; never trust client metrics
    const [historicalTransactions, existingActiveRules] = await Promise.all([
      getHistoricalTransactionsForBacktest(),
      getActiveFraudRules(),
    ]);

    const backtest = runHistoricalBacktest(
      {
        patternType: input.patternType,
        patternValue: validated.normalizedValue,
        action: input.action,
      },
      historicalTransactions,
      { existingActiveRules }
    );

    // Any clean transaction hit requires an explicit analyst confirmation (corpus is small: 1 FP can be 5%).
    if (backtest.falsePositives > 0 && !input.confirmHighFalsePositive) {
      return NextResponse.json(
        {
          error: "HIGH_FALSE_POSITIVE_GUARD",
          falsePositiveRate: backtest.falsePositiveRate,
          falsePositives: backtest.falsePositives,
          falsePositiveTxRefs: backtest.falsePositiveTxRefs,
          backtest,
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const backtestSummary = {
      total: backtest.total,
      totalScams: backtest.totalScams,
      totalClean: backtest.totalClean,
      caughtScams: backtest.caughtScams,
      newlyCaughtScams: backtest.newlyCaughtScams,
      falsePositives: backtest.falsePositives,
      falsePositiveRate: backtest.falsePositiveRate,
      precision: backtest.precision,
      recall: backtest.recall,
      evaluatedAt: backtest.evaluatedAt,
    };

    const result = await approveFraudRule({
      ruleId: input.ruleId,
      name: input.name,
      patternType: input.patternType,
      patternValue: validated.normalizedValue,
      action: input.action,
      sourceCaseId: input.sourceCaseId,
      backtestSummary,
      approvedBy: session.sub,
    });

    if (result.outcome === "not_found") {
      return NextResponse.json(
        { error: "RULE_NOT_FOUND" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        rule: result.rule,
        updatedExisting: result.updatedExisting,
        backtest,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: "DATABASE_UNAVAILABLE" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
