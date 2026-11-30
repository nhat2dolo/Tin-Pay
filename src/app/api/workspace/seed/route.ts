import { NextResponse } from "next/server";
import {
  getOpsSessionFromRequest,
  isTrustedOrigin,
} from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { seedDatabaseIdempotent } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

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
  const rate = checkRateLimit(`ws-seed:${clientIp}`, {
    limit: 10,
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

  try {
    const result = await seedDatabaseIdempotent();
    return NextResponse.json(
      {
        ok: true,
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
