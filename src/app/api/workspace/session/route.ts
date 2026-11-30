import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOpsSessionClearCookieHeader,
  buildOpsSessionSetCookieHeader,
  createOpsSessionToken,
  getOpsSessionFromRequest,
  isTrustedOrigin,
  verifyOpsPasscode,
} from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { getServerEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const CreateSessionSchema = z.object({
  analystName: z.string().trim().min(1).max(64).optional(),
  passcode: z.string().min(1).max(128).optional(),
});

export async function GET(request: Request) {
  const env = getServerEnv();
  const session = getOpsSessionFromRequest(request);
  return NextResponse.json(
    {
      authenticated: session !== null,
      session,
      passcodeRequired: Boolean(
        env.OPS_ACCESS_CODE || env.NODE_ENV === "production"
      ),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json(
      { error: "INVALID_ORIGIN" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const clientIp = extractClientIp(request);
  const rate = checkRateLimit(`ws-session:${clientIp}`, {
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

  let body: unknown = {};
  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      body = JSON.parse(rawText);
    }
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = CreateSessionSchema.safeParse(body);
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

  const env = getServerEnv();
  if (env.OPS_ACCESS_CODE) {
    const provided = parsed.data.passcode ?? "";
    if (!verifyOpsPasscode(provided, env.OPS_ACCESS_CODE)) {
      return NextResponse.json(
        { error: "INVALID_PASSCODE" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
  } else if (env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "OPS_ACCESS_CODE_UNCONFIGURED" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { token, session } = createOpsSessionToken(
      parsed.data.analystName ?? "Analyst Demo"
    );
    return NextResponse.json(
      {
        authenticated: true,
        session,
        passcodeRequired: Boolean(
          env.OPS_ACCESS_CODE || env.NODE_ENV === "production"
        ),
      },
      {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          "Set-Cookie": buildOpsSessionSetCookieHeader(token),
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "SESSION_SECRET_UNCONFIGURED" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: Request) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json(
      { error: "INVALID_ORIGIN" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      authenticated: false,
      session: null,
    },
    {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        "Set-Cookie": buildOpsSessionClearCookieHeader(),
      },
    }
  );
}
