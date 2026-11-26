import { NextResponse } from "next/server";
import { buildFraudEntityGraph } from "@/lib/core/entity-graph";
import { getOpsSessionFromRequest } from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { getWorkspaceSnapshot } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export async function GET(request: Request) {
  const session = getOpsSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { error: "UNAUTHORIZED" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const clientIp = extractClientIp(request);
  const rate = checkRateLimit(`ws-overview:${clientIp}`, {
    limit: 60,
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
    const snapshot = await getWorkspaceSnapshot();
    const graph = buildFraudEntityGraph(snapshot.cases);

    return NextResponse.json(
      {
        cases: snapshot.cases,
        rules: snapshot.rules,
        stats: {
          ...snapshot.stats,
          hubIocCount: graph.hubCount,
        },
        graph,
        fetchedAt: new Date().toISOString(),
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
