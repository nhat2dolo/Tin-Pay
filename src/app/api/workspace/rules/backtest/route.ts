import { NextResponse } from "next/server";
import { z } from "zod";
import type { WorkspaceCaseWithIocs } from "@/lib/core/entity-graph";
import {
  getOpsSessionFromRequest,
  isTrustedOrigin,
} from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import {
  proposeAndBacktestRules,
  validateRulePatternValue,
} from "@/lib/core/rule-proposer";
import {
  getActiveFraudRules,
  getHistoricalTransactionsForBacktest,
  getScanCaseWithIocsById,
} from "@/lib/db/queries";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const BacktestRequestSchema = z.object({
  caseId: z.string().regex(UUID_REGEX).optional(),
  customRule: z
    .object({
      name: z.string().trim().min(1).max(160).optional(),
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
      action: z.enum(["WARN", "COOLING_OFF", "BLOCK"]).default("BLOCK"),
    })
    .optional(),
  locale: z.enum(["vi", "en"]).default("vi"),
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
  const rate = checkRateLimit(`ws-backtest:${clientIp}`, {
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

  const parsed = BacktestRequestSchema.safeParse(rawBody);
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
  if (!input.caseId && !input.customRule) {
    return NextResponse.json(
      { error: "MISSING_CASE_OR_CUSTOM_RULE" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (input.customRule) {
    const validated = validateRulePatternValue(
      input.customRule.patternType,
      input.customRule.patternValue
    );
    if (!validated.ok) {
      return NextResponse.json(
        { error: validated.errorCode },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
  }

  try {
    let scanCase: WorkspaceCaseWithIocs | undefined;
    if (input.caseId) {
      const found = await getScanCaseWithIocsById(input.caseId);
      if (!found) {
        return NextResponse.json(
          { error: "CASE_NOT_FOUND" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      scanCase = found;
    }

    const [historicalTransactions, existingActiveRules] = await Promise.all([
      getHistoricalTransactionsForBacktest(),
      getActiveFraudRules(),
    ]);

    const result = await proposeAndBacktestRules({
      scanCase,
      customCandidate: input.customRule,
      historicalTransactions,
      existingActiveRules,
    });

    return NextResponse.json(
      {
        ok: true,
        caseId: scanCase?.id ?? null,
        ...result,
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
