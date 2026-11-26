import { z } from "zod";
import {
  computeIocKey,
  detectPromptInjectionAttempts,
  extractMaskedPhones,
  maskBankAccount,
  maskPiiText,
  normalizeForInspection,
  sandboxUntrustedInput,
} from "@/lib/core/prompt-guard";
import {
  analyzeUrl,
  extractUrlsFromText,
  type UrlForensicResult,
} from "@/lib/core/url-forensics";
import { parseVietQr, type VietQrParseResult } from "@/lib/core/vietqr";
import type {
  EvidenceBundleJson,
  EvidenceHeuristicSignalJson,
  EvidenceVietQrJson,
  IocEntityType,
  RuleAction,
  RulePatternType,
  RuleStatus,
  VerdictLevel,
} from "@/lib/db/schema";

export interface ActiveFraudRule {
  id: string;
  name: string;
  status: RuleStatus;
  patternType: RulePatternType;
  patternValue: string;
  action: RuleAction;
}

export interface RuleMatchTarget {
  bankBin: string | null;
  accountKeyHmac: string | null;
  domains: string[];
  urls: string[];
  phoneKeyHmacs: string[];
  scamPatterns: string[];
  qrPurpose: string | null;
  text: string;
}

export interface ExtractedIoc {
  entityType: IocEntityType;
  entityKey: string;
  entityDisplay: string;
}

export interface Tier1ScanResult {
  verdict: VerdictLevel;
  riskScore: number;
  fallbackMode: "deterministic_tier1";
  maskedInputSummary: string;
  sandboxedInput: string;
  reverseQuestions: [string, string, string];
  matchedRuleIds: string[];
  iocs: ExtractedIoc[];
  evidenceBundle: EvidenceBundleJson;
}

const activeFraudRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  status: z.enum(["draft", "active", "archived"]),
  patternType: z.enum([
    "bank_account_hmac",
    "bank_bin",
    "domain",
    "domain_keyword",
    "phone_hmac",
    "scam_pattern",
    "qr_purpose_keyword",
  ]),
  patternValue: z.string().min(1),
  action: z.enum(["WARN", "COOLING_OFF", "BLOCK"]),
});

export const Tier1ScanInputSchema = z.object({
  rawQrPayload: z.string().optional(),
  text: z.string().max(12000).optional(),
  urls: z.array(z.string().max(2048)).max(10).optional(),
  amountVnd: z.number().nonnegative().optional(),
  activeRules: z.array(activeFraudRuleSchema).default([]),
  locale: z.enum(["vi", "en"]).default("vi"),
  hmacSecret: z.string().optional(),
});

export type Tier1ScanInput = z.input<typeof Tier1ScanInputSchema>;

type ScamCategory =
  | "impersonation_police_vneid"
  | "fake_shipper_fee"
  | "task_scam_ctv"
  | "fake_receipt_family"
  | "apk_malware_qr"
  | "default";

interface HeuristicPatternSpec {
  code: string;
  category: Exclude<ScamCategory, "default"> | "urgency_pressure";
  weight: number;
  detail: string;
  match: (foldedText: string) => boolean;
}

const HEURISTIC_SPECS: readonly HeuristicPatternSpec[] = [
  {
    code: "IMPERSONATION_POLICE_VNEID",
    category: "impersonation_police_vneid",
    weight: 45,
    detail: "Claims police, VNeID level-2 verification, court warrant, or custody account",
    match: (t) =>
      /(cong an|canh sat|vien kiem sat|toa an|dinh danh muc 2|dinh danh dien tu|vneid|tai khoan tam giu|lenh bat|trieu tap|chuyen tien chung minh)/.test(
        t
      ),
  },
  {
    code: "FAKE_SHIPPER_FEE",
    category: "fake_shipper_fee",
    weight: 35,
    detail: "Requests cancellation/membership/holding fee via shipper narrative",
    match: (t) =>
      /(huy the hoi vien|phi hoan don|phi luu kho|phi kich hoat|the hoi vien|hoan cuoc)/.test(
        t
      ) ||
      (/(shipper|giao hang|buu ta|don hang)/.test(t) &&
        /(chuyen nham|huy don|dong phi|kich hoat|coc|hoi vien|hoan tien)/.test(
          t
        )),
  },
  {
    code: "TASK_SCAM_CTV",
    category: "task_scam_ctv",
    weight: 40,
    detail: "Matches task/CTV deposit-for-commission scam narrative",
    match: (t) =>
      /(cong tac vien|lam nhiem vu|chot don|tang tuong tac|hoa hong cao|nang cap goi|nap tien nhan thuong|rut tien goc)/.test(
        t
      ),
  },
  {
    code: "FAKE_RECEIPT_FAMILY",
    category: "fake_receipt_family",
    weight: 35,
    detail: "Urges immediate transfer for relative emergency or mistaken receipt",
    match: (t) =>
      /(chuyen nham|bill|bien lai|nguoi than|vay gap|gap lam|mac ket|tai khoan moi)/.test(
        t
      ) &&
      /(chuyen giup|chuyen ho|chuyen lai|gui lai|hoan lai|giu dum|khong goi duoc|dang ket|mat may)/.test(
        t
      ),
  },
  {
    code: "APK_MALWARE_LURE",
    category: "apk_malware_qr",
    weight: 45,
    detail: "Instructs victim to install APK or grant Android Accessibility/NFC permissions",
    match: (t) =>
      /(\.apk|file apk|cap quyen tro nang|accessibility|dich vu tro nang|man hinh den|chup khuon mat)/.test(
        t
      ) ||
      (/(tai app|cai app|cai dat ung dung)/.test(t) &&
        /(vneid|dich vu cong|thue|cong an|ngan hang)/.test(t)),
  },
  {
    code: "URGENCY_PRESSURE",
    category: "urgency_pressure",
    weight: 25,
    detail: "Applies short deadline, freeze threat, or secrecy pressure",
    match: (t) =>
      /(trong \d+ phut|ngay lap tuc|khan cap|gap lam|vay gap|chuyen gap|can gap|chuyen ngay|phong toa|khoa tai khoan|cuong che|giu bi mat|khong duoc noi)/.test(
        t
      ),
  },
];

const REVERSE_QUESTIONS: Record<
  ScamCategory,
  { vi: [string, string, string]; en: [string, string, string] }
> = {
  impersonation_police_vneid: {
    vi: [
      "Cơ quan Công an có bao giờ yêu cầu chuyển tiền qua VietQR cá nhân hoặc giữ bí mật với gia đình không?",
      "Bạn đã tắt cuộc gọi hiện tại và gọi trực tiếp số công an phường/xã hoặc ngân hàng chính thức để kiểm chứng chưa?",
      "Vì sao đường link họ gửi không kết thúc bằng tên miền chính thức .gov.vn?",
    ],
    en: [
      "Would Vietnamese police or VNeID ever ask you to transfer money to a personal account or keep it secret?",
      "Have you hung up and called your local police station or official bank hotline directly?",
      "Why does the link not end with an official .gov.vn domain?",
    ],
  },
  fake_shipper_fee: {
    vi: [
      "Bạn đã kiểm tra trực tiếp trạng thái đơn hàng bên trong ứng dụng mua sắm chính thức (Shopee/Lazada/Tiki) chưa?",
      "Nếu thực sự giao nhầm hàng hoặc có thẻ hội viên, vì sao người nhận tiền lại là tài khoản cá nhân thay vì công ty vận chuyển?",
      "Bạn có đang bị hối thúc chuyển tiền ngay để tránh bị trừ tiền tự động hàng tháng không?",
    ],
    en: [
      "Have you checked the order status directly inside the official shopping app?",
      "Why is the recipient a personal account instead of the official courier company?",
      "Are they pressuring you to pay right away to avoid automatic monthly fees?",
    ],
  },
  task_scam_ctv: {
    vi: [
      "Có công việc chính đáng nào bắt người lao động nạp tiền cọc hoặc 'nâng cấp gói' trước khi được rút tiền của chính mình không?",
      "Nếu họ nói đơn vừa rồi bị lỗi hệ thống và phải nạp thêm mới mở khóa được vốn, bạn có đang rơi vào bẫy mất thêm tiền không?",
      "Công ty tuyển dụng có hợp đồng pháp nhân rõ ràng hay chỉ giao tiếp qua nhóm chat Telegram/Zalo?",
    ],
    en: [
      "Does any legitimate job require paying a deposit or upgrading a VIP package before withdrawing your own earnings?",
      "If they claim you must pay more to unlock frozen funds, could that be an escalating sunk-cost trap?",
      "Is there a verifiable legal contract or only anonymous Telegram/Zalo group messages?",
    ],
  },
  fake_receipt_family: {
    vi: [
      "Bạn đã gọi điện thoại thường hoặc gọi video trực tiếp bằng số cũ của người thân/đối tác (không gọi qua tài khoản vừa nhắn) chưa?",
      "Đã thấy tiền thực sự cộng vào số dư tài khoản ngân hàng của bạn chưa, hay chỉ mới thấy ảnh chụp biên lai?",
      "Vì sao người nhắn lại đổi số tài khoản lạ và từ chối nghe cuộc gọi xác nhận?",
    ],
    en: [
      "Have you placed a voice or video call to their original known phone number (outside the current chat)?",
      "Has the money actually settled into your real bank balance, or did you only see a screenshot receipt?",
      "Why are they requesting a transfer to an unfamiliar bank account and refusing to answer a call?",
    ],
  },
  apk_malware_qr: {
    vi: [
      "Ứng dụng có được tải trực tiếp từ Google Play / App Store chính thức hay là tệp .apk gửi qua chat?",
      "Bạn có đang được yêu cầu bật quyền Trợ năng (Accessibility) hoặc quét khuôn mặt/NFC bất thường không?",
      "Nếu ngắt kết nối mạng và hỏi lại ngân hàng qua hotline trên mặt sau thẻ, giao dịch này có còn hợp lệ không?",
    ],
    en: [
      "Is the app downloaded from Google Play / App Store or an .apk file sent over chat?",
      "Are you being asked to grant Accessibility permissions or perform unusual facial/NFC scans?",
      "If you disconnect and call the hotline on the back of your bank card, does the bank confirm this request?",
    ],
  },
  default: {
    vi: [
      "Bạn có chắc chắn đã xác minh danh tính người nhận qua một kênh liên lạc độc lập ngoài cuộc trò chuyện này chưa?",
      "Tên chủ tài khoản và nội dung chuyển khoản giải mã từ VietQR có khớp 100% với mục đích giao dịch thực tế không?",
      "Bạn có đang bị tạo áp lực phải chuyển tiền ngay lập tức không?",
    ],
    en: [
      "Have you independently verified the recipient outside the current chat or call?",
      "Do the decoded VietQR bank/account details and transfer purpose match your real transaction?",
      "Is anyone pressuring you to complete this payment urgently?",
    ],
  },
};

export function foldVietnamese(value: string): string {
  return normalizeForInspection(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, (ch) => (ch === "đ" ? "d" : "D"))
    .toLowerCase();
}

function normalizeHostValue(value: string): string {
  return value.trim().toLowerCase().replace(/\.+$/, "");
}

/**
 * Shared predicate used by both Tier 1 live evaluation and Historical Backtest.
 */
export function matchesFraudRule(
  rule: Pick<ActiveFraudRule, "patternType" | "patternValue">,
  target: RuleMatchTarget
): boolean {
  const rawPattern = rule.patternValue.trim();
  if (!rawPattern) {
    return false;
  }

  switch (rule.patternType) {
    case "bank_account_hmac":
      return (
        target.accountKeyHmac !== null &&
        target.accountKeyHmac === rawPattern.toLowerCase()
      );
    case "bank_bin":
      return (
        target.bankBin !== null &&
        target.bankBin === rawPattern.replace(/\D/g, "")
      );
    case "domain": {
      const candidateDomain = normalizeHostValue(rawPattern);
      return target.domains.some((d) => {
        const clean = normalizeHostValue(d);
        return clean === candidateDomain || clean.endsWith(`.${candidateDomain}`);
      });
    }
    case "domain_keyword": {
      const kw = normalizeHostValue(rawPattern);
      return (
        target.domains.some((d) => normalizeHostValue(d).includes(kw)) ||
        target.urls.some((u) => u.toLowerCase().includes(kw))
      );
    }
    case "phone_hmac":
      return target.phoneKeyHmacs.includes(rawPattern.toLowerCase());
    case "scam_pattern":
      return target.scamPatterns.includes(rawPattern.toLowerCase());
    case "qr_purpose_keyword": {
      const foldedKw = foldVietnamese(rawPattern);
      if (!foldedKw) return false;
      const foldedPurpose = target.qrPurpose
        ? foldVietnamese(target.qrPurpose)
        : "";
      const foldedText = foldVietnamese(target.text);
      return (
        foldedPurpose.includes(foldedKw) || foldedText.includes(foldedKw)
      );
    }
  }
}

function verdictFromScore(score: number): VerdictLevel {
  if (score >= 80) return "BLOCK";
  if (score >= 55) return "COOLING_OFF";
  if (score >= 25) return "WARN";
  return "ALLOW";
}

function maxVerdict(a: VerdictLevel, b: VerdictLevel): VerdictLevel {
  const rank: Record<VerdictLevel, number> = {
    ALLOW: 0,
    WARN: 1,
    COOLING_OFF: 2,
    BLOCK: 3,
  };
  return rank[a] >= rank[b] ? a : b;
}

function addUniqueIoc(
  map: Map<string, ExtractedIoc>,
  entityType: IocEntityType,
  rawValue: string,
  entityDisplay: string,
  hmacSecret?: string
): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const entityKey = computeIocKey(entityType, trimmed, { secret: hmacSecret });
  const compositeKey = `${entityType}:${entityKey}`;
  if (!map.has(compositeKey)) {
    map.set(compositeKey, {
      entityType,
      entityKey,
      entityDisplay,
    });
  }
  return entityKey;
}

function toSafeEvidenceVietQr(
  qr: VietQrParseResult,
  accountKeyHmac: string | null
): EvidenceVietQrJson {
  const bankLabel = qr.bankShortName ?? qr.bankBin ?? "BANK";
  const accountDisplayMasked = qr.accountDisplayMasked
    ? `${bankLabel} · ${qr.accountDisplayMasked}`
    : null;

  return {
    isValid: qr.isValid,
    crcValid: qr.crcValid,
    bankBin: qr.bankBin,
    bankShortName: qr.bankShortName,
    bankName: qr.bankName,
    merchantName: qr.merchantName ? maskPiiText(qr.merchantName) : null,
    accountDisplayMasked,
    accountKeyHmac,
    serviceCode: qr.serviceCode,
    amountVnd: qr.amountVnd,
    currencyCode: qr.currencyCode,
    countryCode: qr.countryCode,
    purposeMasked: qr.purpose ? maskPiiText(qr.purpose) : null,
    isDynamic: qr.isDynamic,
    warnings: [...qr.warnings],
    errorCode: qr.errorCode,
  };
}

/**
 * Tier 1 Deterministic Risk Engine (< 50ms):
 * Combines VietQR EMVCo verification, Zero-SSRF URL Forensics, Prompt-Injection Guard,
 * VN scam heuristics, and live Active Fraud Rules with strict Zero-PII-Leak guarantees.
 */
export function evaluateTier1Scan(rawInput: Tier1ScanInput): Tier1ScanResult {
  const input = Tier1ScanInputSchema.parse(rawInput);
  const rawText = input.text ?? "";
  const iocMap = new Map<string, ExtractedIoc>();

  // 1. VietQR / Quishing URL-QR Pre-Check (run before Prompt Injection & Summary)
  const trimmedQr = input.rawQrPayload?.trim() ?? "";
  let parsedQr: VietQrParseResult | null = null;
  let accountKeyHmac: string | null = null;
  let qrScore = 0;
  let qrUrls: string[] = [];
  let qrPurposeUrls: string[] = [];
  let isUrlQr = false;

  const injectionSources: string[] = [];
  if (rawText) {
    injectionSources.push(rawText);
  }

  if (trimmedQr.length > 0) {
    const candidateQr = parseVietQr(trimmedQr);
    if (candidateQr.isValid) {
      parsedQr = candidateQr;
      if (parsedQr.purpose) {
        qrPurposeUrls = extractUrlsFromText(parsedQr.purpose);
        injectionSources.push(parsedQr.purpose);
      }
    } else {
      const extractedQrUrls = extractUrlsFromText(trimmedQr);
      injectionSources.push(trimmedQr);
      if (extractedQrUrls.length > 0 && !trimmedQr.startsWith("000201")) {
        // Non-VietQR URL payload (Quishing / web URL QR): analyze URLs directly without CRC penalty
        isUrlQr = true;
        qrUrls = extractedQrUrls;
        parsedQr = null;
      } else {
        parsedQr = candidateQr;
        if (extractedQrUrls.length > 0) {
          qrUrls = extractedQrUrls;
        }
      }
    }
  }

  if (parsedQr) {
    if (!parsedQr.crcValid) {
      qrScore += 45;
    } else if (!parsedQr.isValid) {
      qrScore += 35;
    }

    if (parsedQr.warnings.includes("NON_VN_COUNTRY")) qrScore += 20;
    if (parsedQr.warnings.includes("NON_VND_CURRENCY")) qrScore += 20;
    if (parsedQr.warnings.includes("DYNAMIC_PREFILLED_AMOUNT")) qrScore += 10;

    if (parsedQr.bankBin) {
      const binDisplay = parsedQr.bankShortName
        ? `${parsedQr.bankShortName} (${parsedQr.bankBin})`
        : parsedQr.bankBin;
      addUniqueIoc(iocMap, "bank_bin", parsedQr.bankBin, binDisplay, input.hmacSecret);
    }

    if (parsedQr.bankBin && parsedQr.accountNumber) {
      const accountCanonical = `${parsedQr.bankBin}:${parsedQr.accountNumber}`;
      const bankLabel = parsedQr.bankShortName ?? parsedQr.bankBin;
      const displayMasked = `${bankLabel} · ${maskBankAccount(parsedQr.accountNumber)}`;
      accountKeyHmac = addUniqueIoc(
        iocMap,
        "bank_account",
        accountCanonical,
        displayMasked,
        input.hmacSecret
      );
    }
  }

  // 2. Prompt Injection & Text Normalization
  const matchedInjectionPatterns = new Set<string>();
  for (const source of injectionSources) {
    const check = detectPromptInjectionAttempts(source);
    if (check.detected) {
      for (const pat of check.matchedPatterns) {
        matchedInjectionPatterns.add(pat);
      }
    }
  }
  const injectionCheck = {
    detected: matchedInjectionPatterns.size > 0,
    matchedPatterns: Array.from(matchedInjectionPatterns),
  };

  const textForSummary = [
    rawText,
    ...(isUrlQr ? qrUrls : []),
    ...(input.urls ?? []),
  ]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(" | ");
  const maskedInputSummary = maskPiiText(
    textForSummary || (trimmedQr.length > 0 ? "[VIETQR_SCAN]" : "")
  );
  const sandboxedInput = sandboxUntrustedInput(maskedInputSummary);

  // 3. URL Forensics (Zero-SSRF)
  const combinedCandidateUrls = Array.from(
    new Set([
      ...extractUrlsFromText(rawText),
      ...qrUrls,
      ...qrPurposeUrls,
      ...(input.urls ?? []).map((u) => u.trim()).filter(Boolean),
    ])
  ).slice(0, 10);

  const urlResults: UrlForensicResult[] = combinedCandidateUrls.map((u) =>
    analyzeUrl(u)
  );

  for (const urlRes of urlResults) {
    if (urlRes.normalizedHost) {
      addUniqueIoc(
        iocMap,
        "domain",
        urlRes.normalizedHost,
        urlRes.normalizedHost,
        input.hmacSecret
      );
    }
  }

  const maxUrlScore = urlResults.reduce(
    (max, item) => Math.max(max, item.riskScore),
    0
  );

  // 4. Phone IOC Extraction (masked)
  const extractedPhones = extractMaskedPhones(rawText);
  const phoneKeyHmacs: string[] = [];
  for (const phone of extractedPhones) {
    const key = addUniqueIoc(
      iocMap,
      "phone",
      phone.normalized,
      phone.masked,
      input.hmacSecret
    );
    if (key) {
      phoneKeyHmacs.push(key);
    }
  }

  // 5. Vietnamese Scam & Manipulation Heuristics
  const foldedCombinedText = foldVietnamese(
    [rawText, parsedQr?.purpose ?? ""].filter(Boolean).join(" ")
  );
  const heuristicSignals: EvidenceHeuristicSignalJson[] = [];
  const detectedScamPatterns: string[] = [];

  if (
    parsedQr?.isValid &&
    parsedQr.amountVnd !== null &&
    parsedQr.amountVnd > 0 &&
    input.amountVnd !== undefined &&
    input.amountVnd > 0 &&
    Math.round(parsedQr.amountVnd) !== Math.round(input.amountVnd)
  ) {
    parsedQr.warnings.push("AMOUNT_MISMATCH_QR_VS_CHECKOUT");
    heuristicSignals.push({
      code: "AMOUNT_MISMATCH_QR_VS_CHECKOUT",
      category: "apk_malware_qr",
      weight: 35,
      detail: "VietQR Tag 54 pre-filled amount differs from checkout amount",
    });
  }

  for (const spec of HEURISTIC_SPECS) {
    if (foldedCombinedText && spec.match(foldedCombinedText)) {
      heuristicSignals.push({
        code: spec.code,
        category: spec.category,
        weight: spec.weight,
        detail: spec.detail,
      });
      detectedScamPatterns.push(spec.category);
      if (spec.category !== "urgency_pressure") {
        addUniqueIoc(
          iocMap,
          "scam_pattern",
          spec.category,
          spec.category,
          input.hmacSecret
        );
      }
    }
  }

  if (injectionCheck.detected) {
    heuristicSignals.push({
      code: "PROMPT_INJECTION_ATTEMPT",
      category: "security_manipulation",
      weight: 40,
      detail: `Prompt injection directives detected (${injectionCheck.matchedPatterns.join(", ")})`,
    });
  }

  if (isUrlQr) {
    const qrUrlSet = new Set(qrUrls);
    const qrOnlyResults = urlResults.filter((u) => qrUrlSet.has(u.rawUrl));
    if (
      qrOnlyResults.length > 0 &&
      qrOnlyResults.some((u) => !u.isOfficial && u.riskScore === 0) &&
      qrOnlyResults.every((u) => u.riskScore === 0)
    ) {
      heuristicSignals.push({
        code: "NON_VIETQR_URL_PAYLOAD",
        category: "non_vietqr_url",
        weight: 15,
        detail:
          "QR payload encodes an unverified external URL instead of a standard VietQR bank transfer",
      });
    }
  }

  const hasApkUrlSignal = urlResults.some((u) =>
    u.signals.some((s) => s.code === "APK_MALWARE_DOWNLOAD")
  );
  if (hasApkUrlSignal && !detectedScamPatterns.includes("apk_malware_qr")) {
    detectedScamPatterns.push("apk_malware_qr");
  }

  const heuristicScore = heuristicSignals.reduce(
    (sum, sig) => sum + sig.weight,
    0
  );

  // 6. Active Fraud Rules Match (Zero RAM Cache — rules passed per evaluation)
  const matchTarget: RuleMatchTarget = {
    bankBin: parsedQr?.bankBin ?? null,
    accountKeyHmac,
    domains: urlResults.map((u) => u.normalizedHost).filter(Boolean),
    urls: urlResults.map((u) => u.normalizedUrl || u.rawUrl),
    phoneKeyHmacs,
    scamPatterns: detectedScamPatterns,
    qrPurpose: parsedQr?.purpose ?? null,
    text: rawText,
  };

  const matchedRules = input.activeRules.filter(
    (rule) => rule.status === "active" && matchesFraudRule(rule, matchTarget)
  );
  const matchedRuleIds = matchedRules.map((r) => r.id);

  // 7. Combine Score & Verdict
  let riskScore = Math.min(
    100,
    Math.max(maxUrlScore, qrScore) +
      heuristicScore +
      Math.min(maxUrlScore, qrScore) * 0.35
  );
  riskScore = Math.round(Math.min(100, riskScore));

  let verdict = verdictFromScore(riskScore);

  for (const rule of matchedRules) {
    if (rule.action === "BLOCK") {
      riskScore = Math.max(riskScore, 90);
      verdict = maxVerdict(verdict, "BLOCK");
    } else if (rule.action === "COOLING_OFF") {
      riskScore = Math.max(riskScore, 65);
      verdict = maxVerdict(verdict, "COOLING_OFF");
    } else if (rule.action === "WARN") {
      riskScore = Math.max(riskScore, 30);
      verdict = maxVerdict(verdict, "WARN");
    }
  }

  const primaryCategory: ScamCategory =
    (detectedScamPatterns.find((c) => c !== "urgency_pressure") as
      | ScamCategory
      | undefined) ?? "default";
  const reverseQuestionsPair = REVERSE_QUESTIONS[primaryCategory];

  const evidenceBundle: EvidenceBundleJson = {
    vietqr: parsedQr ? toSafeEvidenceVietQr(parsedQr, accountKeyHmac) : null,
    urls: urlResults.map((u) => ({
      rawUrl: maskPiiText(u.rawUrl),
      normalizedHost: u.normalizedHost,
      isOfficial: u.isOfficial,
      riskScore: u.riskScore,
      signals: u.signals.map((s) => s.code),
    })),
    matchedRuleIds,
    heuristicSignals,
    promptInjectionDetected: injectionCheck.detected,
    promptInjectionPatterns: injectionCheck.matchedPatterns,
    reverseQuestions: reverseQuestionsPair,
    sandboxedInputPreview: sandboxedInput.slice(0, 500),
  };

  return {
    verdict,
    riskScore,
    fallbackMode: "deterministic_tier1",
    maskedInputSummary,
    sandboxedInput,
    reverseQuestions: reverseQuestionsPair[input.locale],
    matchedRuleIds,
    iocs: Array.from(iocMap.values()),
    evidenceBundle,
  };
}
