import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getOpsSessionFromRequest,
  isTrustedOrigin,
} from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { resolveScanCasesBatch } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const ResolveBatchRequestSchema = z.object({
  caseIds: z.array(z.string().regex(UUID_REGEX)).min(1).max(20),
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
  const rate = checkRateLimit(`ws-resolve-batch:${clientIp}`, {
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

  const parsed = ResolveBatchRequestSchema.safeParse(rawBody);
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

  try {
    const result = await resolveScanCasesBatch(parsed.data.caseIds);
    return NextResponse.json(
      {
        ok: true,
        resolvedIds: result.resolvedIds,
        resolvedCount: result.resolvedCount,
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
