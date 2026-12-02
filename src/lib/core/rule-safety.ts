import {
  KNOWN_BENIGN_VN_DOMAINS,
  OFFICIAL_VN_ALLOWLIST,
  isKnownBenignVnDomain,
  isOfficialVnDomain,
} from "@/lib/core/url-forensics";
import type { RuleAction, RulePatternType } from "@/lib/db/schema";

/**
 * Hard safety rails applied when an analyst approves a rule (server-side, never trust the UI).
 * The Historical Backtest only sees a small clean corpus, so structural checks catch rules that are
 * "too broad to be safe" even when the sampled false-positive rate happens to look fine.
 */

/** Scam categories that Tier 1 can emit as `scam_pattern` IOCs. `urgency_pressure` is deliberately excluded. */
export const RULE_SCAM_PATTERN_SLUGS: readonly string[] = [
  "impersonation_police_vneid",
  "fake_shipper_fee",
  "task_scam_ctv",
  "fake_receipt_family",
  "apk_malware_qr",
  "credential_phishing",
  "investment_scam",
  "loan_fee_scam",
  "prize_fee_scam",
  "mule_recruitment",
];

const PUBLIC_SUFFIX_LIKE = new Set([
  "com.vn",
  "net.vn",
  "org.vn",
  "gov.vn",
  "edu.vn",
  "ac.vn",
  "biz.vn",
  "info.vn",
  "name.vn",
  "pro.vn",
  "health.vn",
  "int.vn",
  "co.uk",
  "com.au",
  "co.jp",
  "com.sg",
  "com.cn",
  "co.id",
  "co.th",
]);

/** Everyday payment words. A keyword rule built only from these would block ordinary transfers. */
const GENERIC_PURPOSE_TOKENS = new Set([
  "chuyen",
  "tien",
  "khoan",
  "thanh",
  "toan",
  "gui",
  "nap",
  "cho",
  "mua",
  "ban",
  "an",
  "com",
  "trua",
  "toi",
  "sang",
  "hoc",
  "phi",
  "tra",
  "lai",
  "dat",
  "coc",
  "ck",
  "thang",
  "nam",
  "ngay",
  "don",
  "hang",
  "hoa",
  "dich",
  "vu",
  "me",
  "bo",
  "con",
  "anh",
  "chi",
  "em",
]);

const ACTION_RANK: Record<RuleAction, number> = {
  WARN: 0,
  COOLING_OFF: 1,
  BLOCK: 2,
};

export type RuleSafetyErrorCode =
  | "RULE_TOO_BROAD"
  | "OFFICIAL_DOMAIN_PROTECTED"
  | "KEYWORD_MATCHES_OFFICIAL_DOMAIN"
  | "PATTERN_VALUE_TOO_GENERIC"
  | "SCAM_PATTERN_NOT_ENFORCEABLE"
  | "ACTION_TOO_STRICT_FOR_PATTERN";

export type RuleSafetyResult =
  | { ok: true }
  | { ok: false; errorCode: RuleSafetyErrorCode; maxAction?: RuleAction };

/**
 * Highest action a pattern type may enforce. A BIN covers an entire bank, and a scam-category slug is a
 * probabilistic heuristic, so neither may hard-BLOCK on its own.
 */
export function maxActionForPattern(patternType: RulePatternType): RuleAction {
  switch (patternType) {
    case "bank_bin":
      return "WARN";
    case "scam_pattern":
      return "COOLING_OFF";
    default:
      return "BLOCK";
  }
}

function protectedDomainList(): readonly string[] {
  return [...OFFICIAL_VN_ALLOWLIST, ...KNOWN_BENIGN_VN_DOMAINS];
}

/**
 * Validates an already-normalized rule (see `validateRulePatternValue`) against structural safety rails.
 */
export function checkRuleSafety(rule: {
  patternType: RulePatternType;
  patternValue: string;
  action: RuleAction;
}): RuleSafetyResult {
  const maxAction = maxActionForPattern(rule.patternType);
  if (ACTION_RANK[rule.action] > ACTION_RANK[maxAction]) {
    return { ok: false, errorCode: "ACTION_TOO_STRICT_FOR_PATTERN", maxAction };
  }

  const value = rule.patternValue.trim().toLowerCase();

  switch (rule.patternType) {
    case "domain": {
      const host = value.replace(/\.+$/, "");
      if (host.split(".").length < 2 || PUBLIC_SUFFIX_LIKE.has(host)) {
        return { ok: false, errorCode: "RULE_TOO_BROAD" };
      }
      if (isOfficialVnDomain(host) || isKnownBenignVnDomain(host)) {
        return { ok: false, errorCode: "OFFICIAL_DOMAIN_PROTECTED" };
      }
      // A parent of a protected domain (e.g. "com.vn" or "gov.vn") would also match its children.
      if (protectedDomainList().some((d) => d.endsWith(`.${host}`))) {
        return { ok: false, errorCode: "RULE_TOO_BROAD" };
      }
      return { ok: true };
    }
    case "domain_keyword": {
      if (protectedDomainList().some((d) => d.includes(value))) {
        return { ok: false, errorCode: "KEYWORD_MATCHES_OFFICIAL_DOMAIN" };
      }
      return { ok: true };
    }
    case "qr_purpose_keyword": {
      const tokens = value.split(/\s+/).filter(Boolean);
      if (
        value.length < 6 ||
        tokens.length === 0 ||
        tokens.every((tok) => GENERIC_PURPOSE_TOKENS.has(tok))
      ) {
        return { ok: false, errorCode: "PATTERN_VALUE_TOO_GENERIC" };
      }
      return { ok: true };
    }
    case "scam_pattern": {
      if (!RULE_SCAM_PATTERN_SLUGS.includes(value)) {
        return { ok: false, errorCode: "SCAM_PATTERN_NOT_ENFORCEABLE" };
      }
      return { ok: true };
    }
    default:
      return { ok: true };
  }
}
