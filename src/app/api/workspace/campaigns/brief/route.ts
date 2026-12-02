import { NextResponse } from "next/server";
import { z } from "zod";
import { generateCampaignBrief } from "@/lib/core/campaign-brief";
import type { WorkspaceCaseWithIocs } from "@/lib/core/entity-graph";
import {
  getOpsSessionFromRequest,
  isTrustedOrigin,
} from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { getScanCaseWithIocsById } from "@/lib/db/queries";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const CampaignBriefRequestSchema = z.object({
  caseIds: z.array(z.string().regex(UUID_REGEX)).min(1).max(20),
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
  const rate = checkRateLimit(`ws-campaign-brief:${clientIp}`, {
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = CampaignBriefRequestSchema.safeParse(rawBody);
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
  const uniqueCaseIds = Array.from(
    new Set(input.caseIds.map((id) => id.toLowerCase()))
  );

  try {
    const loaded = await Promise.all(
      uniqueCaseIds.map((caseId) => getScanCaseWithIocsById(caseId))
    );
    const validCases = loaded.filter(
      (item): item is WorkspaceCaseWithIocs => item !== null
    );

    if (validCases.length === 0) {
      return NextResponse.json(
        { error: "CASES_NOT_FOUND" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const brief = await generateCampaignBrief({
      cases: validCases,
      locale: input.locale,
    });

    return NextResponse.json(
      {
        ok: true,
        ...brief,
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
