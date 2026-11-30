import { after, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOpsSessionClearCookieHeader,
  buildOpsSessionSetCookieHeader,
  createOpsSessionToken,
  getOpsSessionFromRequest,
  hashAuditIp,
  isTrustedOrigin,
  matchOpsPasscode,
  parseOpsPasscodeEntries,
  sendOpsLoginWebhook,
} from "@/lib/core/ops-session";
import { checkRateLimit, extractClientIp } from "@/lib/core/rate-limit";
import { recordOpsAuditLog } from "@/lib/db/queries";
import type { OpsAuditEventType } from "@/lib/db/schema";
import type { ServerEnv } from "@/lib/env";
import { getServerEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const CreateSessionSchema = z.object({
  analystName: z.string().trim().min(1).max(64).optional(),
  passcode: z.string().min(1).max(128).optional(),
});

function isPasscodeRequired(env: ServerEnv): boolean {
  return Boolean(
    (env.OPS_ACCESS_CODE &&
      parseOpsPasscodeEntries(env.OPS_ACCESS_CODE).length > 0) ||
      env.NODE_ENV === "production"
  );
}

async function emitOpsAudit(params: {
  eventType: OpsAuditEventType;
  actorLabel: string;
  success: boolean;
  clientIp: string;
  userAgent: string | null;
  webhookUrl?: string;
}): Promise<void> {
  const occurredAtIso = new Date().toISOString();
  const ipHash = hashAuditIp(params.clientIp);
  const ipHashPrefix = ipHash.slice(0, 12);

  console.info(
    "[tinpay:ops_audit]",
    JSON.stringify({
      eventType: params.eventType,
      actorLabel: params.actorLabel,
      success: params.success,
      ipHashPrefix,
      occurredAt: occurredAtIso,
    })
  );

  await recordOpsAuditLog({
    eventType: params.eventType,
    actorLabel: params.actorLabel,
    ipHash,
    userAgent: params.userAgent,
    success: params.success,
  });

  if (
    params.webhookUrl &&
    (params.eventType === "login_success" || params.eventType === "login_failed")
  ) {
    const dispatchWebhook = () =>
      sendOpsLoginWebhook({
        webhookUrl: params.webhookUrl,
        eventType: params.eventType,
        actorLabel: params.actorLabel,
        ipHashPrefix,
        occurredAtIso,
      });

    try {
      after(async () => {
        await dispatchWebhook();
      });
    } catch {
      void dispatchWebhook();
    }
  }
}

export async function GET(request: Request) {
  const env = getServerEnv();
  const session = getOpsSessionFromRequest(request);
  return NextResponse.json(
    {
      authenticated: session !== null,
      session,
      passcodeRequired: isPasscodeRequired(env),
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
  const userAgent = request.headers.get("user-agent");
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
  let resolvedAnalyst = parsed.data.analystName ?? "Analyst Demo";

  if (env.OPS_ACCESS_CODE) {
    if (parseOpsPasscodeEntries(env.OPS_ACCESS_CODE).length === 0) {
      return NextResponse.json(
        { error: "OPS_ACCESS_CODE_UNCONFIGURED" },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const result = matchOpsPasscode(
      parsed.data.passcode ?? "",
      env.OPS_ACCESS_CODE
    );
    if (!result.matched) {
      await emitOpsAudit({
        eventType: "login_failed",
        actorLabel: "unknown",
        success: false,
        clientIp,
        userAgent,
        webhookUrl: env.OPS_LOGIN_WEBHOOK_URL,
      });
      return NextResponse.json(
        { error: "INVALID_PASSCODE" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    resolvedAnalyst = result.label ?? parsed.data.analystName ?? "Analyst Demo";
  } else if (env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "OPS_ACCESS_CODE_UNCONFIGURED" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { token, session } = createOpsSessionToken(resolvedAnalyst);
    await emitOpsAudit({
      eventType: "login_success",
      actorLabel: session.sub,
      success: true,
      clientIp,
      userAgent,
      webhookUrl: env.OPS_LOGIN_WEBHOOK_URL,
    });
    return NextResponse.json(
      {
        authenticated: true,
        session,
        passcodeRequired: isPasscodeRequired(env),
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

  const existingSession = getOpsSessionFromRequest(request);
  if (existingSession) {
    const env = getServerEnv();
    await emitOpsAudit({
      eventType: "logout",
      actorLabel: existingSession.sub,
      success: true,
      clientIp: extractClientIp(request),
      userAgent: request.headers.get("user-agent"),
      webhookUrl: env.OPS_LOGIN_WEBHOOK_URL,
    });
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
