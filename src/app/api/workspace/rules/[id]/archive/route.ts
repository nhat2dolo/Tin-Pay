import { NextResponse } from "next/server";
import {
  getOpsSessionFromRequest,
  isTrustedOrigin,
} from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { archiveFraudRule } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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
  const rate = checkRateLimit(`ws-archive:${clientIp}`, {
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

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "INVALID_RULE_ID" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const result = await archiveFraudRule(id);
    if (result.outcome === "not_found") {
      return NextResponse.json(
        { error: "RULE_NOT_FOUND" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        ruleId: result.ruleId,
        status: result.status,
        alreadyArchived: result.alreadyArchived,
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
