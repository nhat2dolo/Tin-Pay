import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { GET as getHealth } from "@/app/api/health/route";
import {
  closeLocalPool,
  resolveDatabaseDriver,
  type AppDb,
} from "@/lib/db/client";
import { getServerEnv } from "@/lib/env";
import {
  DEFAULT_LOCALE,
  DICTIONARIES,
  isValidLocale,
  resolveLocale,
} from "@/lib/i18n";

const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;
const ORIGINAL_DATABASE_DRIVER = process.env.DATABASE_DRIVER;
const ORIGINAL_GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const ORIGINAL_HEALTHCHECK_TOKEN = process.env.HEALTHCHECK_TOKEN;
const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

function collectLeafPaths(
  node: unknown,
  prefix = ""
): Array<{ path: string; value: unknown }> {
  if (node !== null && typeof node === "object" && !Array.isArray(node)) {
    const entries = Object.entries(node as Record<string, unknown>).sort(
      ([a], [b]) => a.localeCompare(b)
    );
    return entries.flatMap(([key, child]) =>
      collectLeafPaths(child, prefix ? `${prefix}.${key}` : key)
    );
  }
  return [{ path: prefix, value: node }];
}

function restoreEnvKey(key: string, original: string | undefined): void {
  const envMap = process.env as Record<string, string | undefined>;
  if (original === undefined) {
    delete envMap[key];
  } else {
    envMap[key] = original;
  }
}

afterEach(() => {
  restoreEnvKey("DATABASE_URL", ORIGINAL_DATABASE_URL);
  restoreEnvKey("DATABASE_DRIVER", ORIGINAL_DATABASE_DRIVER);
  restoreEnvKey("GEMINI_API_KEY", ORIGINAL_GEMINI_API_KEY);
  restoreEnvKey("HEALTHCHECK_TOKEN", ORIGINAL_HEALTHCHECK_TOKEN);
  restoreEnvKey("NODE_ENV", ORIGINAL_NODE_ENV);
});

afterAll(async () => {
  await closeLocalPool();
});

describe("Slice 0 / 0.5 — Walking Skeleton & Hardening smoke checks", () => {
  it("defaults locale to 'vi' and rejects invalid locale values", () => {
    expect(DEFAULT_LOCALE).toBe("vi");
    expect(isValidLocale("vi")).toBe(true);
    expect(isValidLocale("en")).toBe(true);
    expect(isValidLocale("fr")).toBe(false);
    expect(isValidLocale("")).toBe(false);
    expect(isValidLocale(null)).toBe(false);
    expect(isValidLocale("<script>")).toBe(false);

    expect(resolveLocale("en")).toBe("en");
    expect(resolveLocale("fr")).toBe("vi");
    expect(resolveLocale(undefined)).toBe("vi");
    expect(resolveLocale("<script>")).toBe("vi");
  });

  it("enforces full recursive key parity and non-empty strings across vi and en dictionaries", () => {
    const viLeaves = collectLeafPaths(DICTIONARIES.vi);
    const enLeaves = collectLeafPaths(DICTIONARIES.en);

    expect(viLeaves.map((entry) => entry.path)).toEqual(
      enLeaves.map((entry) => entry.path)
    );

    for (const leaf of [...viLeaves, ...enLeaves]) {
      expect(typeof leaf.value).toBe("string");
      expect(String(leaf.value).trim().length).toBeGreaterThan(0);
    }
  });

  it("normalizes blank env strings to undefined and defaults DATABASE_DRIVER to auto", () => {
    const env = getServerEnv({
      DATABASE_URL: "   ",
      DATABASE_DRIVER: "",
      GEMINI_API_KEY: " ",
      HEALTHCHECK_TOKEN: "   ",
    });

    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.DATABASE_DRIVER).toBe("auto");
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.HEALTHCHECK_TOKEN).toBeUndefined();
    expect(env.NODE_ENV).toBe("development");
  });

  it("fails closed when DATABASE_DRIVER has an unsupported enum value", () => {
    expect(() =>
      getServerEnv({
        DATABASE_DRIVER: "mysql",
      })
    ).toThrow();
  });

  it("resolves database driver between none, neon-http, pg, and explicit overrides", () => {
    expect(resolveDatabaseDriver(undefined)).toBe("none");
    expect(resolveDatabaseDriver("   ")).toBe("none");
    expect(
      resolveDatabaseDriver(
        "postgresql://user:pass@ep-cool-rain-123456.ap-southeast-1.aws.neon.tech/tinpay?sslmode=require"
      )
    ).toBe("neon-http");
    expect(
      resolveDatabaseDriver(
        "postgresql://user:pass@ep-demo.neon.build/tinpay?sslmode=require"
      )
    ).toBe("neon-http");
    expect(
      resolveDatabaseDriver(
        "postgresql://tinpay:tinpay_local_dev@127.0.0.1:5432/tinpay_db"
      )
    ).toBe("pg");
    expect(
      resolveDatabaseDriver(
        "postgresql://user:pass@localhost:5432/tinpay",
        "neon-http"
      )
    ).toBe("neon-http");
    expect(
      resolveDatabaseDriver(
        "postgresql://user:pass@ep-demo.neon.tech/tinpay",
        "pg"
      )
    ).toBe("pg");
  });

  it("omits interactive transaction from AppDb at compile-time for neon-http safety", () => {
    type HasTransaction = "transaction" extends keyof AppDb ? true : false;
    const hasTransaction: HasTransaction = false;
    expect(hasTransaction).toBe(false);
  });

  it("returns HTTP 200 unconfigured on default /api/health when DATABASE_URL is unset", async () => {
    delete process.env.DATABASE_URL;
    delete process.env.DATABASE_DRIVER;
    delete process.env.GEMINI_API_KEY;

    const response = await getHealth(new Request("http://localhost/api/health"));
    const payload = (await response.json()) as {
      status: string;
      service: string;
      env: { hasDatabaseUrl: boolean; hasGeminiApiKey: boolean };
      db: { driver: string; status: string; latencyMs: number };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(payload.status).toBe("ok");
    expect(payload.service).toBe("tin-pay");
    expect(payload.env).toEqual({
      hasDatabaseUrl: false,
      hasGeminiApiKey: false,
    });
    expect(payload.db).toEqual({
      driver: "none",
      status: "unconfigured",
      latencyMs: 0,
    });
  });

  it("skips DB query on default /api/health when DATABASE_URL is set (Neon wake-up guard)", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@127.0.0.1:1/tinpay";
    process.env.DATABASE_DRIVER = "pg";

    const response = await getHealth(new Request("http://localhost/api/health"));
    const payload = (await response.json()) as {
      status: string;
      db: { driver: string; status: string; latencyMs: number };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(payload.status).toBe("ok");
    expect(payload.db).toEqual({
      driver: "pg",
      status: "idle_skipped",
      latencyMs: 0,
    });
  });

  it("never leaks credentials, API keys, or health tokens in /api/health?deep=1", async () => {
    const fakeSecretKey = "AIzaSyFakeTestSecretValue12345";
    const fakeHealthToken = "super-secret-health-token-xyz";
    const fakeDbPassword = "SuperSecretPass999";
    const fakeDbUrl = `postgresql://user:${fakeDbPassword}@127.0.0.1:1/tinpay`;

    process.env.GEMINI_API_KEY = fakeSecretKey;
    process.env.HEALTHCHECK_TOKEN = fakeHealthToken;
    process.env.DATABASE_URL = fakeDbUrl;
    process.env.DATABASE_DRIVER = "pg";

    const response = await getHealth(
      new Request("http://localhost/api/health?deep=1")
    );
    const rawBody = await response.text();
    const parsed = JSON.parse(rawBody) as {
      env: { hasDatabaseUrl: boolean; hasGeminiApiKey: boolean };
    };

    expect(parsed.env).toEqual({
      hasDatabaseUrl: true,
      hasGeminiApiKey: true,
    });
    expect(rawBody).not.toContain(fakeSecretKey);
    expect(rawBody).not.toContain(fakeHealthToken);
    expect(rawBody).not.toContain(fakeDbPassword);
    expect(rawBody).not.toContain(fakeDbUrl);
  });

  it("returns HTTP 503 degraded fail-closed on /api/health?deep=1 when Postgres is unreachable", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@127.0.0.1:1/tinpay";
    process.env.DATABASE_DRIVER = "pg";

    const response = await getHealth(
      new Request("http://localhost/api/health?deep=1")
    );
    const payload = (await response.json()) as {
      status: string;
      db: { driver: string; status: string; latencyMs: number };
    };

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(payload.status).toBe("degraded");
    expect(payload.db.driver).toBe("pg");
    expect(payload.db.status).toBe("unreachable");
    expect(payload.db.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("blocks /api/health?deep=1 in production without a matching x-health-token", async () => {
    const envMap = process.env as Record<string, string | undefined>;
    envMap.NODE_ENV = "production";
    envMap.HEALTHCHECK_TOKEN = "prod-health-token-123";
    envMap.DATABASE_URL = "postgresql://user:pass@127.0.0.1:1/tinpay";

    const unauthorized = await getHealth(
      new Request("http://localhost/api/health?deep=1")
    );
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.headers.get("cache-control")).toBe("no-store");
    expect(await unauthorized.json()).toMatchObject({
      status: "unauthorized",
    });

    const wrongToken = await getHealth(
      new Request("http://localhost/api/health?deep=1", {
        headers: { "x-health-token": "wrong-token" },
      })
    );
    expect(wrongToken.status).toBe(401);

    delete envMap.DATABASE_URL;
    const authorized = await getHealth(
      new Request("http://localhost/api/health?deep=1", {
        headers: { "x-health-token": "prod-health-token-123" },
      })
    );
    expect(authorized.status).toBe(200);
    expect(await authorized.json()).toMatchObject({
      status: "ok",
      db: { driver: "none", status: "unconfigured", latencyMs: 0 },
    });
  });

  it("parses OPS_ACCESS_CODE / OPS_SESSION_SECRET in getServerEnv and serves strict CSP with wasm-unsafe-eval in production", async () => {
    const parsedEnv = getServerEnv({
      OPS_ACCESS_CODE: "  ops-pass-2026  ",
      OPS_SESSION_SECRET: "session-secret-xyz",
      NODE_ENV: "production",
    });
    expect(parsedEnv.OPS_ACCESS_CODE).toBe("ops-pass-2026");
    expect(parsedEnv.OPS_SESSION_SECRET).toBe("session-secret-xyz");

    const blankEnv = getServerEnv({
      OPS_ACCESS_CODE: "   ",
      OPS_SESSION_SECRET: "",
    });
    expect(blankEnv.OPS_ACCESS_CODE).toBeUndefined();
    expect(blankEnv.OPS_SESSION_SECRET).toBeUndefined();

    const envMap = process.env as Record<string, string | undefined>;
    try {
      vi.resetModules();
      envMap.NODE_ENV = "production";
      const prodConfig = (await import("../next.config")).default;
      const prodHeaderEntries = (await prodConfig.headers?.()) ?? [];
      const prodCsp = prodHeaderEntries
        .flatMap((entry) => entry.headers)
        .find((h) => h.key === "Content-Security-Policy")?.value;

      expect(prodCsp).toBeDefined();
      expect(prodCsp).toContain("'wasm-unsafe-eval'");
      expect(prodCsp).toContain("object-src 'none'");
      expect(prodCsp).toContain("frame-ancestors 'none'");
      expect(prodCsp).not.toContain("'unsafe-eval'");
    } finally {
      restoreEnvKey("NODE_ENV", ORIGINAL_NODE_ENV);
      vi.resetModules();
    }
  });
});
