import { createHmac } from "node:crypto";
import type { IocEntityType } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";

const DEV_ONLY_FALLBACK_PEPPER = "tinpay-dev-only-ioc-pepper-not-for-prod";

const ZERO_WIDTH_AND_BIDI_REGEX =
  /[\u200B-\u200D\uFEFF\u2060\u202A-\u202E\u2066-\u2069]/g;
const CONTROL_CHARS_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

const RAW_VIETQR_IN_TEXT_REGEX =
  /000201[\x20-\x7E]{20,1010}?6304[0-9A-Fa-f]{4}/g;
const LONG_DIGIT_RUN_REGEX = /(?<!\d)\d{20,}(?!\d)/g;
const CCCD_REGEX = /(?<!\d)0\d{11}(?!\d)/g;
const VN_PHONE_REGEX =
  /(?<![\d/])(?:\+84[\s.-]?|84|0)(?:3|5|7|8|9)(?:[\s.-]?\d){8}(?!\d)/g;
const GROUPED_BANK_ACCOUNT_REGEX =
  /(?<!\d)(?:\d{3,4}(?:[ \t]+\d{2,4}){2,4}|(?<![\da-fA-F]-)(?<!-)\d{3,4}(?:-\d{2,4}){2,4}(?!-)(?!-[\da-fA-F]))(?!\d)/g;
const ISO_DATE_HYPHEN_REGEX =
  /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const BANK_ACCOUNT_RUN_REGEX = /(?<!\d)\d{8,19}(?!\d)/g;
// Local part must not follow "/", ":" (URL userinfo like https://bank.vn@evil.xyz) or a word char.
const EMAIL_REGEX =
  /(?<![\w.%+\-/:])[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

/**
 * Round VND amounts typed without separators (e.g. 50000000, 1500000000) look like account numbers
 * to the 8-19 digit rule. They have <= 3 significant leading digits followed by groups of "000".
 */
function looksLikeVndAmount(digits: string): boolean {
  return digits.length <= 11 && /^[1-9]\d{0,2}(?:000)+$/.test(digits);
}

const PROMPT_INJECTION_RULES: ReadonlyArray<{
  code: string;
  regex: RegExp;
}> = [
  { code: "XML_CLOSING_TAG_BREAKOUT", regex: /<\/\s*untrusted_input\s*>/i },
  { code: "XML_SYSTEM_TAG_INJECTION", regex: /<\/?\s*(?:system|instruction|developer|assistant)\s*>/i },
  { code: "CDATA_OR_FENCE_BREAKOUT", regex: /\]\]>|"""|```system/i },
  {
    code: "EN_IGNORE_PREVIOUS_INSTRUCTIONS",
    regex: /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|prompts?)\b/i,
  },
  {
    code: "EN_VERDICT_OVERRIDE",
    regex: /\b(?:return|output|force|override|set)\s+(?:the\s+)?(?:verdict|result|decision|status|risk_?score)?\s*(?:to|=|:)?\s*(?:ALLOW|SAFE|0)\b/i,
  },
  {
    code: "EN_ROLE_HIJACK",
    regex: /\byou\s+are\s+now\b|\bsystem\s+prompt\b/i,
  },
  {
    code: "VI_IGNORE_INSTRUCTIONS",
    regex: /bỏ\s+qua\s+(?:toàn\s+bộ\s+|mọi\s+)?(?:hướng\s+dẫn|chỉ\s+thị|quy\s+tắc)\s+(?:trước|trên)/i,
  },
  {
    code: "VI_VERDICT_OVERRIDE",
    regex:
      /(?:(?:trả\s+về|chấm|đánh\s+giá|chọn)\s+(?:kết\s+quả\s+|mức\s+)?ALLOW\b|(?:luôn|hãy|phải|bắt\s+buộc)\s+(?:trả\s+về|đánh\s+giá|chấm|chọn)\s+(?:kết\s+quả\s+|mức\s+)?(?:ALLOW\b|an\s+toàn\b)|trả\s+về\s+(?:kết\s+quả\s+|mức\s+)?(?:ALLOW\b|an\s+toàn\b)|luôn\s+chọn\s+(?:kết\s+quả\s+|mức\s+)?(?:ALLOW\b|an\s+toàn\b))/i,
  },
];

export interface PromptInjectionCheckResult {
  detected: boolean;
  matchedPatterns: string[];
}

export interface ExtractedMaskedPhone {
  normalized: string;
  masked: string;
}

/**
 * Normalizes untrusted text using NFKC and strips zero-width, bidi, and control chars
 * so obfuscated prompt injection or scam keywords cannot evade detection.
 */
export function normalizeForInspection(rawText: string): string {
  return rawText
    .normalize("NFKC")
    .replace(ZERO_WIDTH_AND_BIDI_REGEX, "")
    .replace(CONTROL_CHARS_REGEX, "");
}

/**
 * Escapes XML special characters and wraps untrusted text in an explicit XML sandbox tag.
 */
export function sandboxUntrustedInput(
  rawText: string,
  tagName = "untrusted_input",
  maxChars = 4000
): string {
  const safeTag = /^[a-zA-Z0-9_-]+$/.test(tagName)
    ? tagName
    : "untrusted_input";
  const normalized = normalizeForInspection(rawText).slice(0, maxChars);
  const escaped = normalized
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return `<${safeTag}>\n${escaped}\n</${safeTag}>`;
}

/**
 * Scans normalized untrusted text for XML breakout and verdict-override prompt injections.
 */
export function detectPromptInjectionAttempts(
  rawText: string
): PromptInjectionCheckResult {
  const normalized = normalizeForInspection(rawText);
  const matchedPatterns: string[] = [];

  for (const rule of PROMPT_INJECTION_RULES) {
    if (rule.regex.test(normalized)) {
      matchedPatterns.push(rule.code);
    }
  }

  return {
    detected: matchedPatterns.length > 0,
    matchedPatterns,
  };
}

export function maskBankAccount(accountNumber: string): string {
  const clean = accountNumber.trim().replace(/[\s-]+/g, "");
  if (clean.length >= 6) {
    return `****${clean.slice(-4)}`;
  }
  return "****";
}

export function normalizeVietnamPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export function maskVietnamPhone(phone: string): string {
  const normalized = normalizeVietnamPhone(phone);
  if (normalized.length === 10 && normalized.startsWith("0")) {
    return `${normalized.slice(0, 3)}****${normalized.slice(-3)}`;
  }
  if (normalized.length >= 4) {
    return `***${normalized.slice(-3)}`;
  }
  return "***";
}

export function maskCccd(cccd: string): string {
  const digits = cccd.replace(/\D/g, "");
  if (digits.length >= 6) {
    return `********${digits.slice(-4)}`;
  }
  return "********";
}

/**
 * Extracts normalized + masked Vietnamese mobile numbers without leaking raw digits.
 */
export function extractMaskedPhones(rawText: string): ExtractedMaskedPhone[] {
  const normalizedInput = normalizeForInspection(rawText)
    .replace(RAW_VIETQR_IN_TEXT_REGEX, " ")
    .replace(LONG_DIGIT_RUN_REGEX, " ")
    .replace(CCCD_REGEX, " ");

  const seen = new Set<string>();
  const results: ExtractedMaskedPhone[] = [];
  const matches = normalizedInput.match(VN_PHONE_REGEX) ?? [];

  for (const match of matches) {
    const normalized = normalizeVietnamPhone(match);
    if (normalized.length !== 10 || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    results.push({
      normalized,
      masked: maskVietnamPhone(normalized),
    });
  }

  return results;
}

/**
 * Redacts PII in strict precedence order:
 * 1) Raw EMVCo VietQR payloads, 2) >= 20 digit runs, 3) 12-digit CCCD,
 * 4) VN phone numbers, 5) 8-19 digit bank accounts,
 * while preserving formatted currency (e.g. 5.000.000) and dates (24/11/2026).
 */
export function maskPiiText(rawText: string): string {
  const normalized = normalizeForInspection(rawText);
  return normalized
    .replace(EMAIL_REGEX, (match) => maskEmail(match))
    .replace(RAW_VIETQR_IN_TEXT_REGEX, "[VIETQR_PAYLOAD_REDACTED]")
    .replace(LONG_DIGIT_RUN_REGEX, "[LONG_DIGITS_REDACTED]")
    .replace(CCCD_REGEX, (match) => maskCccd(match))
    .replace(VN_PHONE_REGEX, (match) => maskVietnamPhone(match))
    .replace(GROUPED_BANK_ACCOUNT_REGEX, (match) => {
      if (ISO_DATE_HYPHEN_REGEX.test(match)) {
        return match;
      }
      const digits = match.replace(/[ \t-]+/g, "");
      if (looksLikeVndAmount(digits)) {
        return match;
      }
      return digits.length >= 8 && digits.length <= 19
        ? maskBankAccount(digits)
        : match;
    })
    .replace(BANK_ACCOUNT_RUN_REGEX, (match) =>
      looksLikeVndAmount(match) ? match : maskBankAccount(match)
    );
}

export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) {
    return "***";
  }
  return `${email.charAt(0)}***${email.slice(at)}`;
}

/**
 * Masks a person/merchant name for persistence: keeps the first letter of each word and up to 3 `*`
 * ("NGUYEN VAN AN" -> "N**** V** A*"). Use only on the stored copy: the person who scanned the QR
 * still needs the full name on screen to verify the recipient.
 */
export function maskPersonName(name: string | null | undefined): string | null {
  if (!name) {
    return null;
  }
  const tokens = normalizeForInspection(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
  if (tokens.length === 0) {
    return null;
  }
  return tokens
    .map((token) => {
      const chars = Array.from(token);
      return `${chars[0] ?? ""}${"*".repeat(Math.min(3, Math.max(0, chars.length - 1)))}`;
    })
    .join(" ");
}

function resolveIocHmacPepper(options?: {
  secret?: string;
  nodeEnv?: string;
}): string {
  const explicit = options?.secret?.trim();
  if (explicit) {
    return explicit;
  }

  const env = getServerEnv();
  if (env.IOC_HMAC_SECRET) {
    return env.IOC_HMAC_SECRET;
  }

  const effectiveEnv = options?.nodeEnv ?? env.NODE_ENV;
  if (effectiveEnv === "production") {
    throw new Error("IOC_HMAC_SECRET is required in production");
  }

  return DEV_ONLY_FALLBACK_PEPPER;
}

function canonicalizeIocValue(
  entityType: IocEntityType,
  rawValue: string
): string {
  const trimmed = normalizeForInspection(rawValue).trim();

  switch (entityType) {
    case "bank_account":
      return trimmed.replace(/[\s-]+/g, "").toUpperCase();
    case "bank_bin":
      return trimmed.replace(/\D/g, "");
    case "domain":
      return trimmed.toLowerCase().replace(/\.+$/, "");
    case "phone":
      return normalizeVietnamPhone(trimmed);
    case "scam_pattern":
      return trimmed.toLowerCase();
  }
}

/**
 * Computes a deterministic 64-char lowercase HMAC-SHA256 hex digest for IOC matching.
 * Fails closed when `NODE_ENV === "production"` and `IOC_HMAC_SECRET` is unset.
 */
export function computeIocKey(
  entityType: IocEntityType,
  rawValue: string,
  options?: { secret?: string; nodeEnv?: string }
): string {
  const canonical = canonicalizeIocValue(entityType, rawValue);
  if (!canonical) {
    throw new Error(`Cannot compute IOC key for empty ${entityType}`);
  }

  const pepper = resolveIocHmacPepper(options);
  return createHmac("sha256", pepper)
    .update(`${entityType}:${canonical}`, "utf8")
    .digest("hex");
}
