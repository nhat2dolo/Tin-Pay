import { NextResponse } from "next/server";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { escalateScanCase } from "@/lib/db/queries";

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
  const clientIp = extractClientIp(request);
  const rate = checkRateLimit(`escalate:${clientIp}`, {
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

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "INVALID_CASE_ID" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const result = await escalateScanCase(id);

    if (result.outcome === "not_found") {
      return NextResponse.json(
        { error: "CASE_NOT_FOUND" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (result.outcome === "already_resolved") {
      return NextResponse.json(
        {
          error: "CASE_ALREADY_RESOLVED",
          caseId: result.caseId,
          status: result.status,
        },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        caseId: result.caseId,
        status: result.status,
        alreadyEscalated: result.alreadyEscalated,
        verdict: result.verdict,
        riskScore: result.riskScore,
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
