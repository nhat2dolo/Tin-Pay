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

export interface OpsPasscodeEntry {
  label: string | null;
  code: string;
}

/**
 * Parses `OPS_ACCESS_CODE` supporting either a single code or comma-separated `label:code` pairs.
 * Entries without a non-empty secret code (e.g., `"MoMo Judge:"`) are dropped fail-closed.
 */
export function parseOpsPasscodeEntries(expected: string): OpsPasscodeEntry[] {
  if (!expected) {
    return [];
  }

  const entries: OpsPasscodeEntry[] = [];
  for (const rawItem of expected.split(",")) {
    const item = rawItem.trim();
    if (!item) continue;

    const colonIdx = item.indexOf(":");
    if (colonIdx >= 0) {
      const rawLabel = item.slice(0, colonIdx).trim().slice(0, 64);
      const code = item.slice(colonIdx + 1).trim();
      if (code.length > 0) {
        entries.push({
          label: rawLabel.length > 0 ? rawLabel : null,
          code,
        });
      }
    } else if (item.length > 0) {
      entries.push({
        label: null,
        code: item,
      });
    }
  }

  return entries;
}

/**
 * Constant-time SHA-256 verification across all configured passcode entries.
 * Never breaks early so timing does not leak which passcode slot matched.
 */
export function matchOpsPasscode(
  provided: string,
  expected: string
): { matched: boolean; label: string | null } {
  if (!provided || !expected) {
    return { matched: false, label: null };
  }

  const entries = parseOpsPasscodeEntries(expected);
  if (entries.length === 0) {
    return { matched: false, label: null };
  }

  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  let matched = false;
  let matchedLabel: string | null = null;

  for (const entry of entries) {
    const expectedDigest = createHash("sha256")
      .update(entry.code, "utf8")
      .digest();
    const isEqual = timingSafeEqual(providedDigest, expectedDigest);
    if (isEqual && !matched) {
      matched = true;
      matchedLabel = entry.label;
    }
  }

  return { matched, label: matchedLabel };
}

/**
 * Constant-time SHA-256 verification of the Fraud Ops workspace passcode.
 */
export function verifyOpsPasscode(provided: string, expected: string): boolean {
  return matchOpsPasscode(provided, expected).matched;
}

/**
 * Pseudonymizes client IPs for audit logs via HMAC-SHA256 (falls back to SHA-256 if no prod pepper).
 * Never returns the raw IP or throws.
 */
export function hashAuditIp(
  ip: string,
  options?: { secret?: string; nodeEnv?: string }
): string {
  const normalizedIp = ip.trim() || "unknown";
  const payload = `audit_ip:${normalizedIp}`;
  try {
    const pepper = resolveOpsSessionPepper(options);
    return createHmac("sha256", pepper).update(payload, "utf8").digest("hex");
  } catch {
    return createHash("sha256").update(payload, "utf8").digest("hex");
  }
}

/**
 * Zero-SSRF allowlist for Discord ops login webhooks.
 * Permits only HTTPS `discord.com` or `discordapp.com` `/api/webhooks/...` endpoints.
 */
export function isAllowedOpsWebhookUrl(
  rawUrl: string | undefined
): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") {
    return null;
  }
  if (
    parsed.hostname !== "discord.com" &&
    parsed.hostname !== "discordapp.com"
  ) {
    return null;
  }
  if (parsed.username || parsed.password || parsed.port) {
    return null;
  }
  if (
    !parsed.pathname.startsWith("/api/webhooks/") ||
    parsed.pathname.length <= "/api/webhooks/".length
  ) {
    return null;
  }

  return parsed.href;
}

/**
 * Dispatches a non-blocking Discord webhook alert for Fraud Ops login events.
 * Strictly fails open (never throws) and excludes secrets/raw IPs.
 */
export async function sendOpsLoginWebhook(params: {
  webhookUrl?: string;
  eventType: "login_success" | "login_failed" | "logout";
  actorLabel: string;
  ipHashPrefix: string;
  occurredAtIso: string;
}): Promise<boolean> {
  const allowedUrl = isAllowedOpsWebhookUrl(params.webhookUrl);
  if (!allowedUrl) {
    return false;
  }

  const safeActor = params.actorLabel.trim().slice(0, 64) || "unknown";
  const safeIpPrefix = params.ipHashPrefix.slice(0, 12);
  const content = `[Tin Pay Fraud Ops] event=${params.eventType} actor=${safeActor} ipHash=${safeIpPrefix} at=${params.occurredAtIso}`;

  try {
    const res = await fetch(allowedUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({ content }),
      signal: AbortSignal.timeout(2_500),
    });
    return res.ok;
  } catch {
    return false;
  }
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
