interface RateLimitBucket {
  timestamps: number[];
}

export interface RateLimitOptions {
  limit?: number;
  windowMs?: number;
  now?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

const DEFAULT_LIMIT = 15;
const DEFAULT_WINDOW_MS = 60_000;
const MAX_BUCKETS = 1_000;

const rateLimitStore = new Map<string, RateLimitBucket>();

function pruneBuckets(now: number, windowMs: number): void {
  const cutoff = now - windowMs;
  for (const [key, bucket] of rateLimitStore.entries()) {
    const active = bucket.timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      rateLimitStore.delete(key);
    } else {
      bucket.timestamps = active;
    }
  }

  while (rateLimitStore.size >= MAX_BUCKETS) {
    const oldestKey = rateLimitStore.keys().next().value;
    if (oldestKey === undefined) break;
    rateLimitStore.delete(oldestKey);
  }
}

/**
 * Extracts client IP following standard reverse-proxy headers (Vercel / Nginx).
 */
export function extractClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

/**
 * Bounded sliding-window in-memory rate limiter (best-effort per serverless warm instance).
 */
export function checkRateLimit(
  key: string,
  options?: RateLimitOptions
): RateLimitResult {
  const limit = options?.limit ?? DEFAULT_LIMIT;
  const windowMs = options?.windowMs ?? DEFAULT_WINDOW_MS;
  const now = options?.now ?? Date.now();
  const cutoff = now - windowMs;

  if (rateLimitStore.size >= MAX_BUCKETS && !rateLimitStore.has(key)) {
    pruneBuckets(now, windowMs);
  }

  const existing = rateLimitStore.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (recent.length >= limit) {
    const oldestActive = recent[0] ?? now;
    const retryAfterMs = Math.max(1_000, oldestActive + windowMs - now);
    rateLimitStore.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil(retryAfterMs / 1_000),
    };
  }

  recent.push(now);
  rateLimitStore.set(key, { timestamps: recent });

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSec: 0,
  };
}

/**
 * Clears the rate-limit store for deterministic test isolation.
 */
export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}
