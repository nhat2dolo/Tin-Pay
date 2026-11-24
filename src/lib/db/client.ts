import { neon } from "@neondatabase/serverless";
import {
  drizzle as drizzleNeon,
  type NeonHttpDatabase,
} from "drizzle-orm/neon-http";
import {
  drizzle as drizzlePg,
  type NodePgDatabase,
} from "drizzle-orm/node-postgres";
import { Client, Pool } from "pg";
import { schema } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";

export type DatabaseDriver = "none" | "neon-http" | "pg";
export type DatabaseDriverPreference = "auto" | "neon-http" | "pg";
export type DatabaseHealthStatus =
  | "connected"
  | "unconfigured"
  | "unreachable"
  | "idle_skipped";

export interface DatabaseHealthReport {
  driver: DatabaseDriver;
  status: DatabaseHealthStatus;
  latencyMs: number;
}

/**
 * Compile-time transaction guard: `neon-http` throws at runtime on interactive
 * `db.transaction(...)`, so `AppDb` omits `"transaction"` across all environments.
 */
export type AppDb = Omit<
  NeonHttpDatabase<typeof schema> | NodePgDatabase<typeof schema>,
  "transaction"
>;

const globalForDb = globalThis as typeof globalThis & {
  __tinpayPgPool?: Pool;
  __tinpayPgPoolUrl?: string;
};

/**
 * Resolves which PostgreSQL driver to use based on connection URL and explicit preference.
 * Keeps zero lock-in between Neon Serverless HTTP and standard local/containerized Postgres.
 */
export function resolveDatabaseDriver(
  databaseUrl?: string,
  explicitDriver: DatabaseDriverPreference = "auto"
): DatabaseDriver {
  const trimmed = databaseUrl?.trim();
  if (!trimmed) {
    return "none";
  }

  if (explicitDriver !== "auto") {
    return explicitDriver;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "neon.tech" ||
      host.endsWith(".neon.tech") ||
      host === "neon.build" ||
      host.endsWith(".neon.build")
    ) {
      return "neon-http";
    }
  } catch {
    // Fall back to standard pg driver so malformed URLs fail cleanly at query time.
  }

  return "pg";
}

function getOrCreateLocalPool(databaseUrl: string): Pool {
  if (
    globalForDb.__tinpayPgPool &&
    globalForDb.__tinpayPgPoolUrl === databaseUrl
  ) {
    return globalForDb.__tinpayPgPool;
  }

  if (globalForDb.__tinpayPgPool) {
    const previousPool = globalForDb.__tinpayPgPool;
    globalForDb.__tinpayPgPool = undefined;
    globalForDb.__tinpayPgPoolUrl = undefined;
    void previousPool.end().catch(() => {});
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 5,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
  });

  pool.on("error", () => {
    // Prevent idle socket errors from bubbling as uncaught exceptions.
  });

  globalForDb.__tinpayPgPool = pool;
  globalForDb.__tinpayPgPoolUrl = databaseUrl;
  return pool;
}

/**
 * Creates a stateless Drizzle client on Neon HTTP or reuses the bounded local pg.Pool.
 * Per ADR-002 Constraint #3, never caches active fraud rules in server RAM.
 */
export function getDb(): AppDb {
  const env = getServerEnv();
  const driver = resolveDatabaseDriver(env.DATABASE_URL, env.DATABASE_DRIVER);

  if (driver === "none" || !env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (driver === "neon-http") {
    return drizzleNeon(neon(env.DATABASE_URL), { schema });
  }

  return drizzlePg(getOrCreateLocalPool(env.DATABASE_URL), { schema });
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("DB_HEALTH_TIMEOUT"));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Checks PostgreSQL connectivity with abortable HTTP / bounded Pool and Zero-Leak errors.
 */
export async function checkDatabaseHealth(options?: {
  databaseUrl?: string;
  driver?: DatabaseDriverPreference;
  timeoutMs?: number;
}): Promise<DatabaseHealthReport> {
  const hasExplicitUrl = options?.databaseUrl !== undefined;
  const env = hasExplicitUrl ? null : getServerEnv();
  const databaseUrl = options?.databaseUrl ?? env?.DATABASE_URL;
  const preference = options?.driver ?? env?.DATABASE_DRIVER ?? "auto";
  const timeoutMs = options?.timeoutMs ?? 3_000;

  const driver = resolveDatabaseDriver(databaseUrl, preference);
  if (driver === "none" || !databaseUrl) {
    return {
      driver: "none",
      status: "unconfigured",
      latencyMs: 0,
    };
  }

  const startedAt = performance.now();

  try {
    if (driver === "neon-http") {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const sql = neon(databaseUrl, {
          fetchOptions: { signal: controller.signal },
        });
        await sql.query("SELECT 1", [], {
          fetchOptions: { signal: controller.signal },
        });
      } finally {
        clearTimeout(timer);
      }
    } else if (!hasExplicitUrl) {
      const pool = getOrCreateLocalPool(databaseUrl);
      await withTimeout(pool.query("SELECT 1"), timeoutMs);
    } else {
      const client = new Client({
        connectionString: databaseUrl,
        connectionTimeoutMillis: timeoutMs,
        query_timeout: timeoutMs,
      });
      client.on("error", () => {});

      try {
        await withTimeout(
          (async () => {
            await client.connect();
            await client.query("SELECT 1");
          })(),
          timeoutMs
        );
      } finally {
        await client.end().catch(() => {});
      }
    }

    return {
      driver,
      status: "connected",
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
    };
  } catch {
    return {
      driver,
      status: "unreachable",
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
    };
  }
}

/**
 * Closes the singleton local pg.Pool cleanly on shutdown or test teardown.
 */
export async function closeLocalPool(): Promise<void> {
  const pool = globalForDb.__tinpayPgPool;
  globalForDb.__tinpayPgPool = undefined;
  globalForDb.__tinpayPgPoolUrl = undefined;

  if (pool) {
    await pool.end().catch(() => {});
  }
}
