// ZERO-SSRF MODULE: Strictly forbidden from importing fetch, http, https, net, dns, or tls.
import { normalizeForInspection } from "@/lib/core/prompt-guard";

export const MAX_URL_LENGTH = 2048;
export const MAX_EXTRACTED_URLS = 10;

export const OFFICIAL_VN_ALLOWLIST: readonly string[] = [
  "vneid.gov.vn",
  "dichvucong.gov.vn",
  "gdt.gov.vn",
  "bocongan.gov.vn",
  "chinhphu.vn",
  "gov.vn",
  "vietcombank.com.vn",
  "techcombank.com",
  "techcombank.com.vn",
  "mbbank.com.vn",
  "tpb.vn",
  "tpbank.com.vn",
  "momo.vn",
  "bidv.com.vn",
  "vietinbank.vn",
  "agribank.com.vn",
  "acb.com.vn",
  "vpbank.com.vn",
  "sacombank.com.vn",
  "hdbank.com.vn",
  "vib.com.vn",
  "ocb.com.vn",
  "msb.com.vn",
  "shb.com.vn",
  "eximbank.com.vn",
  "shinhan.com.vn",
  "seabank.com.vn",
  "lpbank.com.vn",
  "namabank.com.vn",
  "pvcombank.com.vn",
  "abbank.vn",
  "bacabank.com.vn",
  "baovietbank.vn",
  "kienlongbank.com",
  "ncb-bank.vn",
  "pgbank.com.vn",
  "publicbank.com.vn",
  "saigonbank.com.vn",
  "vietabank.com.vn",
  "vietbank.com.vn",
  "banvietbank.com.vn",
  "bvbank.net.vn",
  "cake.vn",
  "timo.vn",
  "zalopay.vn",
  "vnpay.vn",
  "vnpayment.vn",
  "viettelmoney.vn",
  "evn.com.vn",
  "evnhanoi.vn",
  "evnhcmc.vn",
  "shopee.vn",
  "lazada.vn",
  "tiki.vn",
  "sendo.vn",
  "ghn.vn",
  "ghtk.vn",
  "vnpost.vn",
  "viettelpost.vn",
  "viettelpost.com.vn",
  "jtexpress.vn",
  "vnpt.vn",
  "vnpt.com.vn",
  "viettel.vn",
  "mobifone.vn",
];

/**
 * Popular, well-known benign Vietnamese sites (news, retail, delivery). They are NOT official institutions,
 * so `isOfficial` stays false, but they must not trigger brand/government typosquatting heuristics
 * (e.g. `baochinhphu.vn` contains "chinhphu", `vnexpress.net` is edit-distance 2 from "jtexpress").
 */
export const KNOWN_BENIGN_VN_DOMAINS: readonly string[] = [
  "vnexpress.net",
  "baochinhphu.vn",
  "tuoitre.vn",
  "thanhnien.vn",
  "dantri.com.vn",
  "vietnamnet.vn",
  "vietnamplus.vn",
  "vtv.vn",
  "vov.vn",
  "nhandan.vn",
  "laodong.vn",
  "tienphong.vn",
  "zingnews.vn",
  "cafef.vn",
  "kenh14.vn",
  "24h.com.vn",
  "baomoi.com",
  "nld.com.vn",
  "plo.vn",
  "cand.com.vn",
  "congan.com.vn",
  "viettelstore.vn",
  "shopeefood.vn",
  "thegioididong.com",
  "dienmayxanh.com",
  "fptshop.com.vn",
  "cellphones.com.vn",
  "bachhoaxanh.com",
  "grab.com",
  "be.com.vn",
  "xanhsm.com",
];

const RISKY_TLDS = new Set([
  "xyz",
  "top",
  "click",
  "club",
  "tk",
  "ml",
  "ga",
  "cf",
  "gq",
  "cfd",
  "buzz",
  "work",
  "loan",
  "icu",
  "monster",
  "shop",
  "live",
  "vip",
  "cc",
  "site",
]);

const URL_SHORTENERS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "is.gd",
  "cutt.ly",
  "rb.gy",
  "s.id",
  "tiny.cc",
  "by.com.vn",
]);

const DANGEROUS_EXECUTABLE_EXTENSIONS = [
  ".apk",
  ".xapk",
  ".apkm",
  ".exe",
  ".msi",
  ".scr",
  ".bat",
  ".vbs",
  ".mobileconfig",
  ".ipa",
];

const STANDALONE_NON_DOMAIN_EXTENSIONS = new Set([
  "apk",
  "xapk",
  "apkm",
  "exe",
  "msi",
  "scr",
  "bat",
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "zip",
  "rar",
  "7z",
  "txt",
  "csv",
  "json",
  "doc",
  "docx",
  "xls",
  "xlsx",
]);

const PROTECTED_GOV_KEYWORDS = [
  "vneid",
  "dichvucong",
  "congan",
  "bocongan",
  "tongcucthue",
  "gdt",
  "chinhphu",
  "canhsat",
];

const PROTECTED_BRANDS: readonly string[] = [
  "vietcombank",
  "techcombank",
  "dichvucong",
  "bocongan",
  "vietinbank",
  "agribank",
  "sacombank",
  "eximbank",
  "tongcucthue",
  "viettelpost",
  "viettelmoney",
  "jtexpress",
  "vnpost",
  "seabank",
  "namabank",
  "lpbank",
  "shinhan",
  "zalopay",
  "vneid",
  "vnpay",
  "mbbank",
  "tpbank",
  "congan",
  "vpbank",
  "hdbank",
  "shopee",
  "lazada",
  "viettel",
  "vnpt",
  "momo",
  "bidv",
  "tpb",
  "acb",
  "ocb",
  "vib",
  "vcb",
  "tcb",
  "thue",
  "ghn",
  "ghtk",
  "cake",
  "timo",
  "evn",
];

const SHORT_BRAND_CO_KEYWORDS = new Set([
  "bank",
  "pay",
  "vn",
  "online",
  "login",
  "verify",
  "xacthuc",
  "capnhat",
  "nhantien",
  "nhanqua",
  "nhanthuong",
  "uudai",
  "khuyenmai",
  "cskh",
  "dangnhap",
  "hoantien",
  "huythe",
  "hoivien",
  "support",
  "hotro",
  "app",
  "gov",
  "digibank",
  "smart",
  "ebank",
  "ebanking",
  "vpbank",
  "bvbank",
  "hoadon",
  "tiendien",
  "dienluc",
  "dien",
  "thanhtoan",
  "tangqua",
  "247",
]);

const COMMON_ENGLISH_SHORT_BRANDS = new Set(["cake", "timo"]);

export interface UrlSignal {
  code: string;
  weight: number;
  detail: string;
}

export interface UrlForensicResult {
  rawUrl: string;
  normalizedUrl: string;
  normalizedHost: string;
  isOfficial: boolean;
  riskScore: number;
  signals: UrlSignal[];
}

/**
 * Checks official Vietnamese banking and government domains strictly by label suffix.
 */
export function isOfficialVnDomain(hostname: string): boolean {
  const cleanHost = hostname.toLowerCase().replace(/\.+$/, "");
  if (!cleanHost) {
    return false;
  }

  return OFFICIAL_VN_ALLOWLIST.some(
    (allowed) => cleanHost === allowed || cleanHost.endsWith(`.${allowed}`)
  );
}

/**
 * True for well-known benign Vietnamese sites listed in `KNOWN_BENIGN_VN_DOMAINS` (exact host or subdomain).
 */
export function isKnownBenignVnDomain(hostname: string): boolean {
  const cleanHost = hostname.toLowerCase().replace(/\.+$/, "");
  if (!cleanHost) {
    return false;
  }

  return KNOWN_BENIGN_VN_DOMAINS.some(
    (known) => cleanHost === known || cleanHost.endsWith(`.${known}`)
  );
}

function normalizeHomoglyphs(value: string): string {
  return value
    .toLowerCase()
    .replace(/rn/g, "m")
    .replace(/vv/g, "w")
    .replace(/0/g, "o")
    .replace(/[1|!]/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/8/g, "b");
}

const NORMALIZED_SHORT_BRAND_CO_KEYWORDS = new Set(
  Array.from(SHORT_BRAND_CO_KEYWORDS, normalizeHomoglyphs)
);

function damerauLevenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i += 1) {
    const row = dp[i];
    if (row) row[0] = i;
  }
  const firstRow = dp[0];
  if (firstRow) {
    for (let j = 0; j <= n; j += 1) {
      firstRow[j] = j;
    }
  }

  for (let i = 1; i <= m; i += 1) {
    const row = dp[i];
    const prevRow = dp[i - 1];
    if (!row || !prevRow) continue;

    for (let j = 1; j <= n; j += 1) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      let best = Math.min(
        (prevRow[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        (prevRow[j - 1] ?? 0) + cost
      );

      if (
        i > 1 &&
        j > 1 &&
        a.charAt(i - 1) === b.charAt(j - 2) &&
        a.charAt(i - 2) === b.charAt(j - 1)
      ) {
        const prev2Row = dp[i - 2];
        if (prev2Row) {
          best = Math.min(best, (prev2Row[j - 2] ?? 0) + cost);
        }
      }

      row[j] = best;
    }
  }

  return dp[m]?.[n] ?? Math.max(m, n);
}

function detectTieredBrandImpersonation(host: string): string[] {
  const labels = host
    .toLowerCase()
    .split(".")
    .filter((label) => label.length > 0 && label !== "www");

  if (labels.length === 0) {
    return [];
  }

  const matched = new Set<string>();
  const registrableTokens = labels.slice(0, -1).flatMap((label) =>
    label.split("-").filter((part) => part.length > 0)
  );
  const labelsWithoutTld = labels.slice(0, -1);

  for (const brand of PROTECTED_BRANDS) {
    const len = brand.length;
    const isCommonWordShortBrand = COMMON_ENGLISH_SHORT_BRANDS.has(brand);

    for (const label of labelsWithoutTld) {
      const normalizedLabel = normalizeHomoglyphs(label);
      const tokens = label.split("-").filter((t) => t.length > 0);
      const normalizedTokens = tokens.map(normalizeHomoglyphs);

      if (len <= 4) {
        // <= 4 chars: NO Levenshtein to prevent false positives on demo.*, home.*, etc.
        const exactSubdomainOrLabel =
          !isCommonWordShortBrand && label === brand;
        const homoglyphLabelChanged =
          label !== normalizedLabel && normalizedLabel === brand;
        const hyphenatedWithContext =
          tokens.length >= 2 &&
          normalizedTokens.includes(brand) &&
          tokens.some((token, idx) => {
            const normTok = normalizedTokens[idx] ?? "";
            return (
              normTok !== brand &&
              (SHORT_BRAND_CO_KEYWORDS.has(token) ||
                NORMALIZED_SHORT_BRAND_CO_KEYWORDS.has(normTok))
            );
          });
        const concatenatedWithContext = Array.from(
          SHORT_BRAND_CO_KEYWORDS
        ).some((kw) => {
          const normKw = normalizeHomoglyphs(kw);
          return (
            label === `${brand}${kw}` ||
            label === `${kw}${brand}` ||
            normalizedLabel === `${brand}${normKw}` ||
            normalizedLabel === `${normKw}${brand}`
          );
        });

        if (
          exactSubdomainOrLabel ||
          homoglyphLabelChanged ||
          hyphenatedWithContext ||
          concatenatedWithContext
        ) {
          matched.add(brand);
        }
        continue;
      }

      // Edit distance 2 only for long brands; shorter ones allow 1 (avoids vnexpress <-> jtexpress).
      const maxDist = len >= 10 ? 2 : 1;

      if (normalizedLabel.includes(brand)) {
        matched.add(brand);
        continue;
      }

      for (const token of normalizedTokens) {
        if (token.length < 4) continue;
        if (token === brand) {
          matched.add(brand);
          break;
        }
        const dist = damerauLevenshteinDistance(token, brand);
        if (dist > 0 && dist <= maxDist) {
          matched.add(brand);
          break;
        }
      }
    }

    if (len >= 5 && registrableTokens.includes(brand)) {
      matched.add(brand);
    }
  }

  return Array.from(matched);
}

function isIpv4Address(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const num = Number.parseInt(part, 10);
    return num >= 0 && num <= 255;
  });
}

function isPrivateOrLoopbackHost(host: string): boolean {
  const clean = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    clean === "localhost" ||
    clean === "::1" ||
    clean.startsWith("fe80:") ||
    clean.startsWith("fc") ||
    clean.startsWith("fd")
  ) {
    return true;
  }

  if (!isIpv4Address(clean)) {
    return false;
  }

  const octets = clean.split(".").map((n) => Number.parseInt(n, 10));
  const [a = -1, b = -1] = octets;
  return (
    a === 127 ||
    a === 10 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

function stripTrailingUrlPunctuation(candidate: string): string {
  return candidate.replace(/[.,;:!?)\]}>"']+$/, "");
}

/**
 * Extracts explicit URLs and bare domains from untrusted text without calling DNS or HTTP.
 * Avoids matching email addresses (user@domain.com) and decimal numbers (5.000.000).
 */
export function extractUrlsFromText(text: string): string[] {
  const MAX_CANDIDATE_SCAN = 30;
  const cleanedText = normalizeForInspection(text).replace(/\[\.\]/g, ".");
  const found: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw: string) => {
    const cleaned = stripTrailingUrlPunctuation(raw.trim());
    if (!cleaned || cleaned.length > MAX_URL_LENGTH || seen.has(cleaned)) {
      return;
    }
    seen.add(cleaned);
    found.push(cleaned);
  };

  // 1. Explicit scheme URLs (including @ credential deception like https://bank.vn@evil.xyz)
  const schemeRegex =
    /(?:https?:\/\/|javascript:|data:|intent:\/\/|file:\/\/)[^\s<>"']+/gi;
  for (const match of cleanedText.matchAll(schemeRegex)) {
    if (found.length >= MAX_CANDIDATE_SCAN) break;
    pushUnique(match[0]);
  }

  // 2. Bare domains with optional port & path (e.g., vneid-capnhat.top/app.apk, bit.ly/abc)
  const bareDomainRegex =
    /(?:^|[\s(\["'<])((?:[a-zA-Z0-9-]+\.)+(?:[a-zA-Z]{2,12}|xn--[a-zA-Z0-9-]{2,})(?::\d{1,5})?(?:\/[^\s<>"')\]}]*)?)/g;
  for (const match of cleanedText.matchAll(bareDomainRegex)) {
    if (found.length >= MAX_CANDIDATE_SCAN) break;
    const rawCandidate = match[1];
    if (!rawCandidate) continue;

    // Skip if preceded immediately by '/' or ':' or '@' (part of scheme URL or email local@domain)
    const matchIndex = match.index ?? 0;
    const candidateStart = matchIndex + match[0].indexOf(rawCandidate);
    const charBefore =
      candidateStart > 0 ? cleanedText.charAt(candidateStart - 1) : "";
    if (charBefore === "@" || charBefore === "/" || charBefore === ":") {
      continue;
    }

    const cleaned = stripTrailingUrlPunctuation(rawCandidate);
    const hostPart = (cleaned.split("/")[0] ?? "").split(":")[0] ?? "";
    const tld = hostPart.split(".").pop()?.toLowerCase() ?? "";

    // Ignore standalone file names like "report.pdf" or "app.apk" when no path is attached
    if (
      !cleaned.includes("/") &&
      STANDALONE_NON_DOMAIN_EXTENSIONS.has(tld)
    ) {
      continue;
    }

    // Ignore if already captured as full-scheme URL
    const alreadyCovered = found.some(
      (existing) =>
        existing.includes(`://${cleaned}`) || existing === `https://${cleaned}`
    );
    if (!alreadyCovered) {
      pushUnique(cleaned);
    }
  }

  const prioritized = [
    ...found.filter((candidate) => {
      try {
        const candidateUrl = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)
          ? candidate
          : `https://${candidate}`;
        return !isOfficialVnDomain(new URL(candidateUrl).hostname);
      } catch {
        return true;
      }
    }),
    ...found.filter((candidate) => {
      try {
        const candidateUrl = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)
          ? candidate
          : `https://${candidate}`;
        return isOfficialVnDomain(new URL(candidateUrl).hostname);
      } catch {
        return false;
      }
    }),
  ];

  return prioritized.slice(0, MAX_EXTRACTED_URLS);
}

/**
 * Performs 100% static Zero-SSRF forensic analysis on a single URL or bare domain.
 */
export function analyzeUrl(rawUrl: string): UrlForensicResult {
  const trimmed = normalizeForInspection(rawUrl).replace(/\[\.\]/g, ".").trim();
  const signals: UrlSignal[] = [];

  if (!trimmed) {
    return {
      rawUrl,
      normalizedUrl: "",
      normalizedHost: "",
      isOfficial: false,
      riskScore: 0,
      signals,
    };
  }

  if (trimmed.length > MAX_URL_LENGTH) {
    signals.push({
      code: "URL_TOO_LONG",
      weight: 35,
      detail: `URL length exceeds ${MAX_URL_LENGTH} chars`,
    });
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("intent:") ||
    lower.startsWith("file:")
  ) {
    signals.push({
      code: "DANGEROUS_SCHEME",
      weight: 90,
      detail: "Dangerous non-HTTP URL scheme detected",
    });
    return {
      rawUrl: trimmed,
      normalizedUrl: trimmed.slice(0, MAX_URL_LENGTH),
      normalizedHost: "",
      isOfficial: false,
      riskScore: 95,
      signals,
    };
  }

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  const candidateForParsing = hasExplicitScheme
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidateForParsing);
  } catch {
    signals.push({
      code: "MALFORMED_URL",
      weight: 45,
      detail: "Malformed URL syntax",
    });
    if (/xn--/i.test(candidateForParsing)) {
      signals.push({
        code: "PUNYCODE_IDN_HOMOGRAPH",
        weight: 60,
        detail: "Malformed Punycode IDN label detected",
      });
    }
    const malformedScore = Math.min(
      100,
      signals.reduce((sum, item) => sum + item.weight, 0)
    );
    return {
      rawUrl: trimmed,
      normalizedUrl: trimmed,
      normalizedHost: "",
      isOfficial: false,
      riskScore: malformedScore,
      signals,
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  const isOfficial = isOfficialVnDomain(host);

  if (parsed.username || parsed.password) {
    signals.push({
      code: "AT_SYMBOL_CREDENTIAL_DECEPTION",
      weight: 80,
      detail: "Authority section contains '@' userinfo spoofing target host",
    });
  }

  const labels = host.split(".");
  if (labels.some((label) => label.startsWith("xn--"))) {
    signals.push({
      code: "PUNYCODE_IDN_HOMOGRAPH",
      weight: 60,
      detail: `Internationalized Punycode domain (${host})`,
    });
  }

  const isIpHost = isIpv4Address(host) || host.includes(":");
  if (isIpHost) {
    signals.push({
      code: "IP_LITERAL_HOST",
      weight: 55,
      detail: `Direct IP host (${host}) used instead of domain`,
    });
  }

  if (isPrivateOrLoopbackHost(host)) {
    signals.push({
      code: "PRIVATE_OR_LOOPBACK_HOST",
      weight: 40,
      detail: `Local/private network target (${host})`,
    });
  }

  const rawPathAndQuery = `${parsed.pathname}${parsed.search}`;
  let decodedPathAndQuery = rawPathAndQuery;
  try {
    decodedPathAndQuery = decodeURIComponent(rawPathAndQuery);
  } catch {
    decodedPathAndQuery = rawPathAndQuery.replace(/%2e/gi, ".");
  }
  const lowerPathAndQuery =
    `${rawPathAndQuery} ${decodedPathAndQuery}`.toLowerCase();
  if (
    DANGEROUS_EXECUTABLE_EXTENSIONS.some((ext) =>
      lowerPathAndQuery.includes(ext)
    )
  ) {
    signals.push({
      code: "APK_MALWARE_DOWNLOAD",
      weight: 85,
      detail: "URL references executable installer package (.apk/.xapk/.exe/.msi)",
    });
  }

  const tld = labels.at(-1) ?? "";
  if (RISKY_TLDS.has(tld) && !isOfficial) {
    signals.push({
      code: "RISKY_TLD",
      weight: 25,
      detail: `High-abuse TLD (.${tld})`,
    });
  }

  if (URL_SHORTENERS.has(host)) {
    signals.push({
      code: "URL_SHORTENER",
      weight: 30,
      detail: `Obfuscated shortener (${host})`,
    });
  }

  if (!isOfficial && !isKnownBenignVnDomain(host)) {
    const matchedBrands = detectTieredBrandImpersonation(host);
    if (matchedBrands.length > 0) {
      const hasGovKeyword = matchedBrands.some((b) =>
        PROTECTED_GOV_KEYWORDS.includes(b)
      );
      if (hasGovKeyword) {
        signals.push({
          code: "FAKE_GOV_DOMAIN",
          weight: 70,
          detail: `Non-.gov.vn host impersonates government entity (${matchedBrands.join(", ")})`,
        });
      } else {
        signals.push({
          code: "VN_BRAND_TYPOSQUATTING",
          weight: 55,
          detail: `Host resembles protected Vietnamese brand (${matchedBrands.join(", ")})`,
        });
      }
    } else if (
      PROTECTED_GOV_KEYWORDS.some((kw) => {
        if (kw.length <= 4) {
          return labels.slice(0, -1).some((label) => {
            const normLabel = normalizeHomoglyphs(label);
            return normLabel === kw || normLabel.split("-").includes(kw);
          });
        }
        return normalizeHomoglyphs(host).includes(kw);
      })
    ) {
      signals.push({
        code: "FAKE_GOV_DOMAIN",
        weight: 65,
        detail: "Non-.gov.vn host contains Vietnamese government keywords",
      });
    }
  }

  if (hasExplicitScheme && parsed.protocol === "http:" && !isOfficial) {
    signals.push({
      code: "INSECURE_HTTP_SCHEME",
      weight: 10,
      detail: "Unencrypted HTTP transport",
    });
  }

  const totalWeight = signals.reduce((sum, item) => sum + item.weight, 0);
  const riskScore = Math.min(100, totalWeight);

  return {
    rawUrl: trimmed,
    normalizedUrl: parsed.href,
    normalizedHost: host,
    isOfficial,
    riskScore,
    signals,
  };
}
