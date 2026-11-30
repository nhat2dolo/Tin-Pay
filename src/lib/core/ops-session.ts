import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";

export const OPS_SESSION_COOKIE_NAME = "tinpay_ops_session";
export const OPS_SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

const DEV_ONLY_SESSION_FALLBACK_PEPPER =
  "tinpay-dev-only-ops-session-pepper-not-for-prod";

const OpsSessionPayloadSchema = z.object({
  sub: z.string().min(1).max(64),
  role: z.literal("fraud_analyst"),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
});

export type OpsSession = z.infer<typeof OpsSessionPayloadSchema>;

function resolveOpsSessionPepper(options?: {
  secret?: string;
  nodeEnv?: string;
}): string {
  const explicit = options?.secret?.trim();
  if (explicit) {
    return explicit;
  }

  const env = getServerEnv();
  if (env.OPS_SESSION_SECRET) {
    return env.OPS_SESSION_SECRET;
  }
  if (env.IOC_HMAC_SECRET) {
    return env.IOC_HMAC_SECRET;
  }

  const effectiveEnv = options?.nodeEnv ?? env.NODE_ENV;
  if (effectiveEnv === "production") {
    throw new Error(
      "OPS_SESSION_SECRET or IOC_HMAC_SECRET is required in production"
    );
  }

  return DEV_ONLY_SESSION_FALLBACK_PEPPER;
}

/**
 * Constant-time SHA-256 verification of the Fraud Ops workspace passcode.
 */
export function verifyOpsPasscode(provided: string, expected: string): boolean {
  if (!provided || !expected) {
    return false;
  }
  const providedDigest = createHash("sha256")
    .update(provided, "utf8")
    .digest();
  const expectedDigest = createHash("sha256")
    .update(expected, "utf8")
    .digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Validates that browser `Origin` matches the server host (`X-Forwarded-Host` / `Host` / URL).
 * Requests without an `Origin` header (e.g. non-browser API clients/tests) are allowed;
 * explicit `Origin: null` or mismatched hosts are rejected to mitigate CSRF.
 */
export function isTrustedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) {
    return true;
  }

  const trimmedOrigin = origin.trim();
  if (!trimmedOrigin || trimmedOrigin.toLowerCase() === "null") {
    return false;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(trimmedOrigin);
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
    return false;
  }

  const originHost = parsedOrigin.host.toLowerCase();
  const expectedHosts = new Set<string>();

  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedHost) {
    expectedHosts.add(forwardedHost);
  }

  const hostHeader = request.headers.get("host")?.trim().toLowerCase();
  if (hostHeader) {
    expectedHosts.add(hostHeader);
  }

  if (expectedHosts.size === 0) {
    try {
      expectedHosts.add(new URL(request.url).host.toLowerCase());
    } catch {
      return false;
    }
  }

  return expectedHosts.has(originHost);
}

function signSessionPayload(payloadB64: string, pepper: string): string {
  return createHmac("sha256", pepper)
    .update(`ops_session:${payloadB64}`, "utf8")
    .digest("hex");
}

/**
 * Creates a stateless HMAC-SHA256 signed session token for Surface 2 Demo Fraud Ops analysts.
 * Fails closed in production when IOC_HMAC_SECRET is missing.
 */
export function createOpsSessionToken(
  analystName = "Analyst Demo",
  options?: { secret?: string; nodeEnv?: string; nowSec?: number }
): { token: string; session: OpsSession } {
  const pepper = resolveOpsSessionPepper(options);
  const nowSec =
    options?.nowSec !== undefined
      ? Math.floor(options.nowSec)
      : Math.floor(Date.now() / 1000);
  const cleanSub = analystName.trim().slice(0, 64) || "Analyst Demo";

  const session: OpsSession = {
    sub: cleanSub,
    role: "fraud_analyst",
    iat: nowSec,
    exp: nowSec + OPS_SESSION_TTL_SECONDS,
  };

  const payloadB64 = Buffer.from(JSON.stringify(session), "utf8").toString(
    "base64url"
  );
  const sigHex = signSessionPayload(payloadB64, pepper);

  return {
    token: `${payloadB64}.${sigHex}`,
    session,
  };
}

/**
 * Verifies a signed `tinpay_ops_session` token using constant-time HMAC comparison.
 * Fails closed (returns null) on tampering, expiry, malformed payload, or missing prod secret.
 */
export function verifyOpsSessionToken(
  token: string | null | undefined,
  options?: { secret?: string; nodeEnv?: string; nowSec?: number }
): OpsSession | null {
  if (!token || typeof token !== "string") {
    return null;
  }

  const parts = token.trim().split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [payloadB64, providedHex] = parts;
  if (!payloadB64 || !providedHex || !/^[0-9a-f]{64}$/.test(providedHex)) {
    return null;
  }

  let pepper: string;
  try {
    pepper = resolveOpsSessionPepper(options);
  } catch {
    return null;
  }

  const expectedHex = signSessionPayload(payloadB64, pepper);
  const providedBuf = Buffer.from(providedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  let rawJson: unknown;
  try {
    const decoded = Buffer.from(payloadB64, "base64url").toString("utf8");
    rawJson = JSON.parse(decoded);
  } catch {
    return null;
  }

  const parsed = OpsSessionPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    return null;
  }

  const nowSec =
    options?.nowSec !== undefined
      ? Math.floor(options.nowSec)
      : Math.floor(Date.now() / 1000);

  if (parsed.data.exp <= nowSec || parsed.data.iat > nowSec + 60) {
    return null;
  }

  return parsed.data;
}

/**
 * Extracts and verifies `tinpay_ops_session` from an incoming Request's Cookie header.
 */
export function getOpsSessionFromRequest(
  request: Request,
  options?: { secret?: string; nodeEnv?: string; nowSec?: number }
): OpsSession | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = pair.slice(0, eqIndex).trim();
    if (name !== OPS_SESSION_COOKIE_NAME) continue;

    const rawValue = pair.slice(eqIndex + 1).trim();
    try {
      const decoded = decodeURIComponent(rawValue);
      return verifyOpsSessionToken(decoded, options);
    } catch {
      return null;
    }
  }

  return null;
}

export function buildOpsSessionSetCookieHeader(
  token: string,
  options?: { secure?: boolean; nodeEnv?: string }
): string {
  const isProd =
    options?.secure ??
    (options?.nodeEnv ?? getServerEnv().NODE_ENV) === "production";
  const attributes = [
    `${OPS_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${OPS_SESSION_TTL_SECONDS}`,
  ];
  if (isProd) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}

export function buildOpsSessionClearCookieHeader(options?: {
  secure?: boolean;
  nodeEnv?: string;
}): string {
  const isProd =
    options?.secure ??
    (options?.nodeEnv ?? getServerEnv().NODE_ENV) === "production";
  const attributes = [
    `${OPS_SESSION_COOKIE_NAME}=`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    "Max-Age=0",
  ];
  if (isProd) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}
