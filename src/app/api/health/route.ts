import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  checkDatabaseHealth,
  resolveDatabaseDriver,
} from "@/lib/db/client";
import { getServerEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function isValidHealthToken(
  provided: string | null,
  expected: string | undefined
): boolean {
  if (!provided || !expected) {
    return false;
  }

  const providedHash = createHash("sha256").update(provided, "utf8").digest();
  const expectedHash = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(providedHash, expectedHash);
}

export async function GET(request?: Request) {
  const timestamp = new Date().toISOString();

  try {
    const env = getServerEnv();
    const deep = request
      ? new URL(request.url).searchParams.get("deep") === "1"
      : false;

    if (!deep) {
      const driver = resolveDatabaseDriver(
        env.DATABASE_URL,
        env.DATABASE_DRIVER
      );

      return NextResponse.json(
        {
          status: "ok",
          service: "tin-pay",
          version: "0.1.0",
          timestamp,
          env: {
            hasDatabaseUrl: Boolean(env.DATABASE_URL),
            hasGeminiApiKey: Boolean(env.GEMINI_API_KEY),
          },
          db: {
            driver,
            status: driver === "none" ? "unconfigured" : "idle_skipped",
            latencyMs: 0,
          },
        },
        {
          status: 200,
          headers: NO_STORE_HEADERS,
        }
      );
    }

    if (
      env.NODE_ENV === "production" &&
      !isValidHealthToken(
        request?.headers.get("x-health-token") ?? null,
        env.HEALTHCHECK_TOKEN
      )
    ) {
      return NextResponse.json(
        {
          status: "unauthorized",
          service: "tin-pay",
          version: "0.1.0",
          timestamp,
        },
        {
          status: 401,
          headers: NO_STORE_HEADERS,
        }
      );
    }

    const db = await checkDatabaseHealth({
      driver: env.DATABASE_DRIVER,
    });
    const isDegraded = db.status === "unreachable";

    return NextResponse.json(
      {
        status: isDegraded ? "degraded" : "ok",
        service: "tin-pay",
        version: "0.1.0",
        timestamp,
        env: {
          hasDatabaseUrl: Boolean(env.DATABASE_URL),
          hasGeminiApiKey: Boolean(env.GEMINI_API_KEY),
        },
        db,
      },
      {
        status: isDegraded ? 503 : 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        service: "tin-pay",
        version: "0.1.0",
        timestamp,
        env: {
          hasDatabaseUrl: Boolean(process.env.DATABASE_URL?.trim()),
          hasGeminiApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
        },
        db: {
          driver: "none",
          status: "unreachable",
          latencyMs: 0,
        },
      },
      {
        status: 503,
        headers: NO_STORE_HEADERS,
      }
    );
  }
}
