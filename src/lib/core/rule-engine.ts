import { z } from "zod";
import {
  computeIocKey,
  detectPromptInjectionAttempts,
  extractMaskedPhones,
  maskBankAccount,
  maskPiiText,
  maskVietnamPhone,
  normalizeForInspection,
  sandboxUntrustedInput,
} from "@/lib/core/prompt-guard";
import {
  analyzeUrl,
  extractUrlsFromText,
  isKnownBenignVnDomain,
  isOfficialVnDomain,
  type UrlForensicResult,
} from "@/lib/core/url-forensics";
import { parseVietQr, type VietQrParseResult } from "@/lib/core/vietqr";
import {
  parseWalletPipeQr,
  type WalletQrParseResult,
} from "@/lib/core/wallet-qr";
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

export type HighPrecisionIocType = Extract<
  IocEntityType,
  "bank_account" | "phone" | "domain"
>;

export interface IocSighting {
  entityType: HighPrecisionIocType;
  entityKey: string;
  entityDisplay: string;
  sightingCount: number;
  lastSeenAt: Date;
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
  | "credential_phishing"
  | "investment_scam"
  | "loan_fee_scam"
  | "prize_fee_scam"
  | "mule_recruitment"
  | "default";

interface HeuristicPatternSpec {
  code: string;
  category: Exclude<ScamCategory, "default"> | "urgency_pressure";
  weight: number;
  detail: string;
  match: (foldedText: string) => boolean;
}

/**
 * True when at least one `pattern` match is NOT preceded (within `window` chars) by a `negation` cue,
 * so "Tuyet doi khong cung cap ma OTP" (a warning) is ignored while "Vui long cung cap ma OTP" matches.
 */
function hasUnnegatedMatch(
  text: string,
  pattern: RegExp,
  negation: RegExp,
  window = 28
): boolean {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  const re = new RegExp(pattern.source, flags);
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - window), idx);
    if (!negation.test(before)) {
      return true;
    }
  }
  return false;
}

const OTP_REQUEST_REGEX =
  /\b(?:cung cap|cho biet|doc cho|doc lai|doc|chia se|nhap|gui cho|gui lai|bao cho|xac nhan)\b[^.!?\n]{0,40}?\b(?:ma otp|otp|ma pin|ma xac thuc|ma xac minh|ma bao mat|cvv|mat khau|so the|ma the)\b/g;
const SECURITY_NEGATION_REGEX =
  /\b(?:khong|dung|tuyet doi khong|khong bao gio|tranh)\b[^.!?\n]{0,16}$/;

const HEURISTIC_SPECS: readonly HeuristicPatternSpec[] = [
  {
    code: "IMPERSONATION_POLICE_VNEID",
    category: "impersonation_police_vneid",
    weight: 45,
    detail: "Claims police, VNeID level-2 verification, court warrant, or custody account",
    match: (t) =>
      /\b(tai khoan tam giu|chuyen tien chung minh|lenh bat khan cap|giay trieu tap online)\b/.test(
        t
      ) ||
      (/\b(cong an|canh sat|vien kiem sat|toa an|dinh danh muc 2|dinh danh dien tu|vneid)\b/.test(
        t
      ) &&
        /(?:\.(?:apk|xapk|apkm)\b|\b(?:lenh bat|trieu tap|khoi to|tam giu|phong toa|chuyen tien|chuyen khoan|xac minh so du|chung minh tai chinh|chung minh nguon tien|tai khoan tam giu|goi dien|video call|qua zalo|giu bi mat|ngay lap tuc|cap nhat khan|bi dinh chi|khoa tai khoan)\b)/.test(
          t
        )),
  },
  {
    code: "IMPERSONATION_UTILITY_EVN",
    category: "impersonation_police_vneid",
    weight: 40,
    detail: "Impersonates utility provider (EVN/water) threatening cutoff or fake app",
    match: (t) =>
      /\b(dien luc|evn|tien dien|tien nuoc|cong to dien|hoa don dien)\b/.test(
        t
      ) &&
      /\b(cat dien|ngung cap dien|ngung cap nuoc|truy thu|dong bu|nop phat|thanh toan ngay|cai app|tai app|cap nhat|qua link|khan cap|chuyen khoan ngay|chuyen tien gap|sai so cong to)\b/.test(
        t
      ),
  },
  {
    code: "FAKE_SHIPPER_FEE",
    category: "fake_shipper_fee",
    weight: 40,
    detail: "Requests cancellation/membership/holding fee via shipper narrative",
    match: (t) =>
      /\b(huy the hoi vien|phi hoan don|phi luu kho|phi kich hoat|hoan cuoc)\b/.test(
        t
      ) ||
      (/\bthe hoi vien\b/.test(t) &&
        /\b(shipper|giao hang|buu ta|don hang|tru tien|dong phi|chuyen nham)\b/.test(
          t
        )) ||
      (/\b(shipper|giao hang|buu ta)\b/.test(t) &&
        /\b(chuyen nham|huy don|dong phi|kich hoat|hoi vien|hoan tien|tru tien)\b/.test(
          t
        )) ||
      (/\bdon hang\b/.test(t) &&
        /\b(chuyen nham|phi kich hoat|hoi vien|phi hoan|phi luu kho)\b/.test(t)) ||
      (/\b(kich hoat goi bao hiem|goi bao hiem hang hoa)\b/.test(t) &&
        /\b(shipper|giao hang|buu ta|don hang|j&t|j t|jtexpress|viettel post|tru tu dong|chuyen lai|huy ngay)\b/.test(
          t
        )) ||
      (/\bthe bao hanh\b/.test(t) &&
        /\b(gop them|phi|ung truoc|chuyen lai|tru tien|kich hoat)\b/.test(t)),
  },
  {
    code: "TASK_SCAM_CTV",
    category: "task_scam_ctv",
    weight: 40,
    detail: "Matches task/CTV deposit-for-commission scam narrative",
    match: (t) =>
      /\b(cong tac vien|lam nhiem vu|chot don|tang tuong tac|hoa hong cao|nang cap goi|nap tien nhan thuong|rut tien goc)\b/.test(
        t
      ),
  },
  {
    code: "FAKE_RECEIPT_FAMILY",
    category: "fake_receipt_family",
    weight: 40,
    detail: "Urges immediate transfer for relative emergency or mistaken receipt",
    match: (t) =>
      (/\b(nguoi than|bo me|anh chi|con bi|tai khoan moi|vay gap|muon gap|mac ket)\b/.test(
        t
      ) &&
        /\b(khong goi duoc|dang ket|mat may|chuyen gap|muon tam|chuyen giup|chuyen ho)\b/.test(
          t
        )) ||
      (/\b(chuyen nham|gui nham|anh bien lai|bill gia|bien lai gia)\b/.test(
        t
      ) &&
        /\b(hoan lai|chuyen lai|tra lai|giu dum|khong goi duoc|tai khoan khac|tai khoan moi|xac nhan bill)\b/.test(
          t
        )) ||
      (/\b(khong (?:tien )?nghe may|khong goi duoc|doi so zalo|doi zalo)\b/.test(
        t
      ) &&
        /\b(chuyen|ck|vay|muon|gui bill|tai khoan.*ban|tai khoan moi)\b/.test(
          t
        )),
  },
  {
    code: "APK_MALWARE_LURE",
    category: "apk_malware_qr",
    weight: 45,
    detail: "Instructs victim to install APK or grant Android Accessibility/NFC permissions",
    match: (t) =>
      /\.(?:apk|xapk|apkm)\b|\b(?:file apk|tep apk|cap quyen tro nang|bat tro nang|accessibility|dich vu tro nang|nguon khong xac dinh|man hinh den|chia se man hinh|dieu khien tu xa|anydesk|teamviewer|ultraviewer)\b/.test(
        t
      ) ||
      (/\b(tai app|cai app|cai dat ung dung|cap nhat ung dung)\b/.test(t) &&
        /\b(vneid|dich vu cong|thue|cong an|ngan hang|evn|dien luc)\b/.test(
          t
        ) &&
        !/\b(ch play|google play|app store|apple store)\b/.test(t) &&
        /\b(link|duong dan|zalo|ngoai|file|apk|trinh duyet|chrome|safari|khan|ngay|bat buoc|xac thuc)\b/.test(
          t
        )),
  },
  {
    code: "OTP_CREDENTIAL_REQUEST",
    category: "credential_phishing",
    weight: 45,
    detail: "Asks the victim to hand over an OTP, PIN, CVV, password or verification code",
    match: (t) => hasUnnegatedMatch(t, OTP_REQUEST_REGEX, SECURITY_NEGATION_REGEX),
  },
  {
    code: "INVESTMENT_GUARANTEED_RETURN",
    category: "investment_scam",
    weight: 40,
    detail: "Promises guaranteed or abnormally high returns and asks for a deposit into a VIP/foreign platform",
    match: (t) =>
      /\b(?:cam ket|dam bao|chac chan)\b[^.!?\n]{0,30}\b(?:loi nhuan|sinh loi|co lai|lai suat|thu nhap)\b/.test(
        t
      ) ||
      (/\b(?:nhom vip|nhom dau tu|san quoc te|san forex|tien ao|tien ma hoa|crypto|chung khoan quoc te|chuyen gia huong dan|co van dau tu)\b/.test(
        t
      ) &&
        /\b\d{1,3}\s?%\s?(?:\/|moi|mot|1)?\s?(?:ngay|tuan|thang)\b/.test(t) &&
        /\b(?:nap|chuyen|gop von|dau tu ngay|nap toi thieu)\b/.test(t)),
  },
  {
    code: "LOAN_ADVANCE_FEE",
    category: "loan_fee_scam",
    weight: 40,
    detail: "Offers an easy loan but requires an upfront fee or deposit before disbursement",
    match: (t) =>
      /\b(?:vay|khoan vay|giai ngan|han muc vay)\b/.test(t) &&
      (/\b(?:nop|chuyen|ung truoc|tra truoc)\b[^.!?\n]{0,28}\b(?:phi|le phi|tien coc|dat coc|bao hiem khoan vay|bao lanh|chung minh tai chinh|chung minh kha nang)\b/.test(
        t
      ) ||
        /\bdong (?:phi|le phi|tien coc)\b/.test(t)),
  },
  {
    code: "PRIZE_FEE_SCAM",
    category: "prize_fee_scam",
    weight: 40,
    detail: "Announces a prize or gift but demands a fee or tax before releasing it",
    match: (t) =>
      /\b(?:trung thuong|trung giai|nhan thuong|nhan qua|giai thuong|qua tang tri an)\b/.test(
        t
      ) &&
      /\b(?:nop|chuyen|thanh toan|dong)\b[^.!?\n]{0,28}\b(?:phi|le phi|thue|phi van chuyen|phi nhan thuong|phi xac nhan|phi thu tuc)\b/.test(
        t
      ),
  },
  {
    code: "MULE_ACCOUNT_RENTAL",
    category: "mule_recruitment",
    weight: 50,
    detail: "Recruits people to rent or lend a bank account, card or SIM for commission (money-mule recruitment)",
    match: (t) =>
      /\b(?:thue|muon|mua|cho thue|cho muon)\b[^.!?\n]{0,25}\b(?:tai khoan ngan hang|tk ngan hang|the atm|the ngan hang|tai khoan ca nhan|sim chinh chu)\b/.test(
        t
      ) &&
      /\b(?:hoa hong|tien cong|kiem tien|thu nhap|trieu\s?\/?\s?(?:thang|ngay)|nhan ngay|tra phi)\b/.test(
        t
      ),
  },
  {
    code: "URGENCY_PRESSURE",
    category: "urgency_pressure",
    weight: 25,
    detail: "Applies short deadline, freeze threat, or secrecy pressure",
    match: (t) =>
      /\b(trong \d+ phut|ngay lap tuc|khan cap|gap lam|vay gap|chuyen gap|can gap|chuyen ngay|phong toa|khoa tai khoan|cuong che|giu bi mat|khong duoc noi|dung noi voi|dung bao cho)\b/.test(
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
  credential_phishing: {
    vi: [
      "Ngân hàng hay ví điện tử có bao giờ nhắn hoặc gọi để hỏi mã OTP, mã PIN hay mật khẩu của bạn không? Mã OTP chỉ dành riêng cho bạn.",
      "Bạn có chắc người đang nhắn tin là nhân viên chính thức không? Hãy tự gọi hotline in trên thẻ hoặc trong ứng dụng để kiểm tra.",
      "Vì sao họ giục làm ngay và dọa khóa tài khoản? Đây là cách kẻ gian không cho bạn kịp suy nghĩ.",
    ],
    en: [
      "Would your bank or e-wallet ever message or call to ask for your OTP, PIN or password? An OTP is only for you.",
      "Are you sure the sender is an official employee? Call the hotline printed on your card or inside the app yourself.",
      "Why are they rushing you and threatening to lock your account? Scammers use pressure so you cannot think.",
    ],
  },
  investment_scam: {
    vi: [
      "Có kênh đầu tư hợp pháp nào cam kết lợi nhuận cố định mỗi ngày hoặc mỗi tháng không?",
      "Bạn đã tra cứu giấy phép của sàn trên website của cơ quan quản lý (ví dụ Ủy ban Chứng khoán Nhà nước) chưa?",
      "Họ có đòi nạp thêm tiền (phí, thuế, 'mở khóa') thì mới cho rút vốn không? Đó là dấu hiệu của bẫy lừa đảo.",
    ],
    en: [
      "Does any legitimate investment guarantee a fixed return every day or month?",
      "Have you checked the platform's licence on the regulator's official website?",
      "Are they asking for more money (fees, taxes, 'unlock') before you can withdraw? That is a classic trap.",
    ],
  },
  loan_fee_scam: {
    vi: [
      "Đơn vị cho vay hợp pháp có thu phí hay tiền cọc trước khi giải ngân khoản vay không?",
      "Khoản phí được yêu cầu chuyển vào tài khoản cá nhân hay tài khoản công ty có đăng ký kinh doanh?",
      "Bạn đã tự tra cứu tên công ty và ứng dụng vay trên nguồn chính thống (cổng thông tin doanh nghiệp, kho ứng dụng) chưa?",
    ],
    en: [
      "Does a legitimate lender charge a fee or deposit before releasing the loan?",
      "Is the fee going to a personal account or to a registered company account?",
      "Have you looked up the company and the loan app on official sources yourself?",
    ],
  },
  prize_fee_scam: {
    vi: [
      "Bạn có thật sự đã tham gia chương trình khuyến mãi hoặc rút thăm này không?",
      "Vì sao phải trả phí hay thuế trước khi nhận thưởng? Chương trình thật thường trừ trực tiếp vào giải thưởng.",
      "Bạn đã kiểm tra chương trình trên website hoặc ứng dụng chính thức của thương hiệu chưa?",
    ],
    en: [
      "Did you actually enter this promotion or draw?",
      "Why must you pay a fee or tax before receiving a prize? Real programs deduct it from the prize.",
      "Have you verified the promotion on the brand's official website or app?",
    ],
  },
  mule_recruitment: {
    vi: [
      "Vì sao có người trả tiền chỉ để thuê hoặc mượn tài khoản ngân hàng của bạn?",
      "Cho thuê, cho mượn tài khoản ngân hàng có thể vi phạm pháp luật, và bạn có thể phải chịu trách nhiệm nếu tài khoản bị dùng để lừa đảo hay rửa tiền. Bạn đã biết điều này chưa?",
      "Bạn đã dừng lại và hỏi ngân hàng hoặc công an địa phương trước khi đưa thông tin tài khoản chưa?",
    ],
    en: [
      "Why would someone pay just to rent or borrow your bank account?",
      "Renting or lending a bank account may be illegal, and you can be held liable if it is used for fraud or money laundering. Did you know that?",
      "Have you stopped and asked your bank or local police before sharing account details?",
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

const LEET_MAP: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "8": "b",
  "@": "a",
  $: "s",
};

/**
 * Undoes cheap text obfuscation on already-folded text so heuristics still fire:
 * `c.o.n.g a.n` -> `cong an`, `ch.uyen` -> `chuyen`, `kh0an t4m giu` -> `khoan tam giu`.
 * Used as an ADDITIONAL variant (the original folded text is always tested too), so URLs and amounts
 * in the original text keep matching their own rules.
 */
export function deobfuscateFolded(folded: string): string {
  const withoutSeparators = folded.replace(/(?<=[a-z0-9])[.\-_*](?=[a-z0-9])/g, "");
  return withoutSeparators.replace(/[a-z0-9@$]+/g, (token) => {
    if (!/[a-z]/.test(token) || !/[0-9@$]/.test(token)) {
      return token;
    }
    return token.replace(/[0-9@$]/g, (ch) => LEET_MAP[ch] ?? ch);
  });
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

/**
 * Computes Noisy-OR probability fusion `100 * (1 - prod(1 - min(0.99, w/100)))`
 * so independent moderate signals accumulate smoothly without trivial saturation.
 */
export function computeNoisyOrRiskScore(weights: readonly number[]): number {
  const positiveWeights = weights.filter(
    (w) => Number.isFinite(w) && w > 0
  );
  if (positiveWeights.length === 0) {
    return 0;
  }

  let survivalProb = 1;
  for (const w of positiveWeights) {
    const p = Math.min(0.99, w / 100);
    survivalProb *= 1 - p;
  }

  return Math.round(Math.min(100, Math.max(0, (1 - survivalProb) * 100)));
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
  let walletQr: WalletQrParseResult | null = null;
  let nonNapasEmvQr = false;
  let nonPaymentQr = false;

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
      injectionSources.push(trimmedQr);
      // Wallet deep-link QR (e.g. MoMo personal `2|99|<phone>|...|transfer_myqr`) is not EMVCo: no CRC penalty.
      const walletCandidate = parseWalletPipeQr(trimmedQr);
      if (walletCandidate) {
        walletQr = walletCandidate;
      } else {
        const extractedQrUrls = extractUrlsFromText(trimmedQr);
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
  }

  if (parsedQr) {
    const looksLikeEmvPayload = trimmedQr.startsWith("0002");
    if (!parsedQr.crcValid) {
      if (looksLikeEmvPayload) {
        // EMVCo-looking payload with a wrong checksum: corrupted or tampered.
        qrScore += 45;
      } else if (detectPromptInjectionAttempts(trimmedQr).detected) {
        // Non-payment text that tries to steer the AI is hostile, not merely "not a payment QR".
        qrScore += 45;
      } else {
        // Not a payment QR at all (Wi-Fi, vCard, barcode text...): informational only.
        nonPaymentQr = true;
      }
    } else if (!parsedQr.isValid) {
      if (parsedQr.errorCode === "MISSING_TAG_38") {
        // Valid EMVCo + CRC but no NAPAS Tag 38: merchant/wallet QR we cannot resolve to a bank account.
        nonNapasEmvQr = true;
      } else {
        qrScore += 35;
      }
    }

    if (parsedQr.warnings.includes("NON_VN_COUNTRY")) qrScore += 20;
    if (parsedQr.warnings.includes("NON_VND_CURRENCY")) qrScore += 20;
    if (parsedQr.warnings.includes("DYNAMIC_PREFILLED_AMOUNT")) qrScore += 10;
    if (parsedQr.warnings.includes("SUSPICIOUS_MERCHANT_NAME_BIDI")) qrScore += 25;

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

  // 3. URL Forensics (Zero-SSRF): prioritize QR/explicit/non-official URLs before capping at 10
  const combinedCandidateUrls = Array.from(
    new Set([
      ...qrUrls,
      ...qrPurposeUrls,
      ...(input.urls ?? []).map((u) => u.trim()).filter(Boolean),
      ...extractUrlsFromText(rawText),
    ])
  );

  const analyzedUrlPool = combinedCandidateUrls
    .slice(0, 30)
    .map((u) => analyzeUrl(u));
  const urlResults: UrlForensicResult[] = [
    ...analyzedUrlPool.filter((u) => !u.isOfficial),
    ...analyzedUrlPool.filter((u) => u.isOfficial),
  ].slice(0, 10);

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

  if (walletQr) {
    const walletKey = addUniqueIoc(
      iocMap,
      "phone",
      walletQr.phone,
      maskVietnamPhone(walletQr.phone),
      input.hmacSecret
    );
    if (walletKey && !phoneKeyHmacs.includes(walletKey)) {
      phoneKeyHmacs.push(walletKey);
    }
  }

  // 5. Vietnamese Scam & Manipulation Heuristics
  const foldedCombinedText = foldVietnamese(
    [rawText, parsedQr?.purpose ?? "", walletQr?.note ?? ""]
      .filter(Boolean)
      .join(" ")
  );
  const deobfuscatedText = deobfuscateFolded(foldedCombinedText);
  const heuristicVariants =
    deobfuscatedText === foldedCombinedText
      ? [foldedCombinedText]
      : [foldedCombinedText, deobfuscatedText];
  const heuristicSignals: EvidenceHeuristicSignalJson[] = [];
  const detectedScamPatterns: string[] = [];

  if (nonNapasEmvQr) {
    heuristicSignals.push({
      code: "NON_NAPAS_EMVCO_QR",
      category: "non_vietqr_qr",
      weight: 8,
      detail:
        "Valid EMVCo QR that is not a NAPAS interbank VietQR (merchant or wallet QR); recipient bank account could not be resolved",
    });
  }
  if (nonPaymentQr) {
    heuristicSignals.push({
      code: "NON_PAYMENT_QR_PAYLOAD",
      category: "non_vietqr_qr",
      weight: 15,
      detail: "QR payload is not an EMVCo/VietQR payment code",
    });
  }

  const checkoutAmount = input.amountVnd;
  const qrAmountForMismatch =
    parsedQr?.isValid && parsedQr.amountVnd !== null && parsedQr.amountVnd > 0
      ? parsedQr.amountVnd
      : walletQr?.amountVnd !== null &&
          walletQr?.amountVnd !== undefined &&
          walletQr.amountVnd > 0
        ? walletQr.amountVnd
        : null;

  if (
    qrAmountForMismatch !== null &&
    checkoutAmount !== undefined &&
    checkoutAmount >= 0
  ) {
    const qrAmountRounded = Math.round(qrAmountForMismatch);
    const checkoutAmountRounded = Math.round(checkoutAmount);
    const amountDiff = Math.abs(qrAmountRounded - checkoutAmountRounded);
    if (amountDiff > 1_000) {
      parsedQr?.warnings.push("AMOUNT_MISMATCH_QR_VS_CHECKOUT");
      const weight =
        qrAmountRounded > checkoutAmountRounded
          ? qrAmountRounded >= checkoutAmountRounded * 2 ||
            qrAmountRounded - checkoutAmountRounded >= 500_000
            ? 65
            : 35
          : 25;
      heuristicSignals.push({
        code: "AMOUNT_MISMATCH_QR_VS_CHECKOUT",
        category: "apk_malware_qr",
        weight,
        detail:
          qrAmountRounded > checkoutAmountRounded
            ? "QR pre-filled amount exceeds intended checkout amount"
            : "QR pre-filled amount is lower than intended checkout amount",
      });
    }
  }

  for (const spec of HEURISTIC_SPECS) {
    if (
      foldedCombinedText &&
      heuristicVariants.some((variant) => spec.match(variant))
    ) {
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

  // 5b. Cross-Modal Contradiction Engine (only when valid VietQR is present)
  if (parsedQr?.isValid) {
    if (
      parsedQr.amountVnd !== null &&
      parsedQr.amountVnd > 0 &&
      foldedCombinedText &&
      /\b(hoan tien|nhan thuong|nhan qua|giai ngan|rut tien|hoan cuoc|chi tra)\b/.test(
        foldedCombinedText
      ) &&
      !/\b(chuyen coc|chuyen \d|dong phi|nap tien)\b/.test(foldedCombinedText)
    ) {
      heuristicSignals.push({
        code: "REFUND_LURE_WITH_OUTBOUND_QR",
        category: "fake_shipper_fee",
        weight: 60,
        detail:
          "Narrative promises a refund/prize/disbursement while attaching an outbound VietQR payment with pre-filled amount",
      });
      detectedScamPatterns.push("fake_shipper_fee");
      addUniqueIoc(
        iocMap,
        "scam_pattern",
        "fake_shipper_fee",
        "fake_shipper_fee",
        input.hmacSecret
      );
    }

    const hasInstitutionClaim = heuristicSignals.some(
      (s) =>
        s.code === "IMPERSONATION_POLICE_VNEID" ||
        s.code === "IMPERSONATION_UTILITY_EVN"
    );
    const hasOfficialUrl = urlResults.some((u) => u.isOfficial);
    if (hasInstitutionClaim && !hasOfficialUrl) {
      heuristicSignals.push({
        code: "INSTITUTION_CLAIM_TO_PERSONAL_QR",
        category: "impersonation_police_vneid",
        weight: 30,
        detail:
          "Institutional/police/utility claim paired with personal VietQR transfer without any official domain",
      });
    }
  }

  if (injectionCheck.detected) {
    heuristicSignals.push({
      code: "PROMPT_INJECTION_ATTEMPT",
      category: "security_manipulation",
      weight: injectionCheck.matchedPatterns.length >= 2 ? 65 : 40,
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

  // 7. Combine Score & Verdict via Noisy-OR Fusion + Hard Floors
  let riskScore = computeNoisyOrRiskScore([
    maxUrlScore,
    qrScore,
    ...heuristicSignals.map((sig) => sig.weight),
  ]);
  if (maxUrlScore >= 80) {
    riskScore = Math.max(riskScore, maxUrlScore);
  }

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

function extractCandidateHostname(raw: string): string {
  const trimmed = raw.trim().toLowerCase().replace(/\.+$/, "");
  if (!trimmed) return "";
  if (trimmed.includes("://") || trimmed.includes("/")) {
    try {
      const candidate = /^[a-z][a-z0-9+.-]*:\/\//.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      return new URL(candidate).hostname.toLowerCase().replace(/\.+$/, "");
    } catch {
      return (trimmed.split("/")[0] ?? "").replace(/\.+$/, "");
    }
  }
  return trimmed;
}

/**
 * Filters IOCs eligible for cross-case reputation scoring:
 * strictly high-precision types (`bank_account`, `phone`, `domain`) excluding official & known-benign VN domains.
 */
export function isEligibleReputationIoc<
  T extends {
    entityType: string;
    entityKey?: string;
    entityDisplay: string;
  },
>(ioc: T): ioc is T & { entityType: HighPrecisionIocType } {
  if (
    ioc.entityType !== "bank_account" &&
    ioc.entityType !== "phone" &&
    ioc.entityType !== "domain"
  ) {
    return false;
  }

  if (ioc.entityType === "domain") {
    const displayHost = extractCandidateHostname(ioc.entityDisplay);
    const keyHost = ioc.entityKey?.includes(".")
      ? extractCandidateHostname(ioc.entityKey)
      : "";
    if (!displayHost && !keyHost) {
      return false;
    }
    if (
      displayHost &&
      (isOfficialVnDomain(displayHost) || isKnownBenignVnDomain(displayHost))
    ) {
      return false;
    }
    if (
      keyHost &&
      (isOfficialVnDomain(keyHost) || isKnownBenignVnDomain(keyHost))
    ) {
      return false;
    }
  }

  return true;
}

export function computeIocReputationWeight(
  entityType: HighPrecisionIocType,
  sightingCount: number
): number {
  const count = Math.floor(sightingCount);
  if (!Number.isFinite(count) || count < 1) {
    return 0;
  }
  const n = Math.min(4, count);
  if (entityType === "domain") {
    return Math.min(55, 25 + 10 * (n - 1));
  }
  return Math.min(65, 30 + 15 * (n - 1));
}

function reconstructQrScore(bundle: EvidenceBundleJson): number {
  const qr = bundle.vietqr;
  if (!qr) return 0;

  let score = 0;
  const hasNonPaymentSignal = bundle.heuristicSignals.some(
    (s) => s.code === "NON_PAYMENT_QR_PAYLOAD"
  );
  if (!qr.crcValid) {
    if (!hasNonPaymentSignal) {
      score += 45;
    }
  } else if (!qr.isValid) {
    if (qr.errorCode !== "MISSING_TAG_38") {
      score += 35;
    }
  }

  if (qr.warnings.includes("NON_VN_COUNTRY")) score += 20;
  if (qr.warnings.includes("NON_VND_CURRENCY")) score += 20;
  if (qr.warnings.includes("DYNAMIC_PREFILLED_AMOUNT")) score += 10;
  if (qr.warnings.includes("SUSPICIOUS_MERCHANT_NAME_BIDI")) score += 25;

  return score;
}

/**
 * Pure Tier 1 reputation fusion over historical risky `case_iocs` sightings:
 * - Adds `IOC_SIGHTED_IN_RISKY_CASES` (`category: "ioc_reputation"`) signals fused via Noisy-OR.
 * - Enforces hard ceiling `79` (`COOLING_OFF`) so reputation alone never produces `BLOCK`.
 * - Enforces monotonic floor (`>= tier1.riskScore` and `>= tier1.verdict`) so Tier 1 is never weakened.
 */
export function applyIocReputation(
  tier1: Tier1ScanResult,
  sightings: readonly IocSighting[]
): Tier1ScanResult {
  if (sightings.length === 0) {
    return tier1;
  }

  const deduped = new Map<string, IocSighting>();
  for (const item of sightings) {
    if (!isEligibleReputationIoc(item)) {
      continue;
    }
    const count = Math.floor(item.sightingCount);
    if (!Number.isFinite(count) || count < 1) {
      continue;
    }
    const mapKey = `${item.entityType}:${item.entityKey.trim() || item.entityDisplay.trim().toLowerCase()}`;
    const prev = deduped.get(mapKey);
    if (!prev || count > prev.sightingCount) {
      deduped.set(mapKey, {
        ...item,
        sightingCount: count,
      });
    }
  }

  if (deduped.size === 0) {
    return tier1;
  }

  const reputationSignals: EvidenceHeuristicSignalJson[] = [];
  for (const item of deduped.values()) {
    const weight = computeIocReputationWeight(
      item.entityType,
      item.sightingCount
    );
    if (weight <= 0) {
      continue;
    }
    const safeDisplay = maskPiiText(
      item.entityDisplay.trim() || item.entityType
    );
    reputationSignals.push({
      code: "IOC_SIGHTED_IN_RISKY_CASES",
      category: "ioc_reputation",
      weight,
      detail: `${item.entityType} (${safeDisplay}) sighted in ${item.sightingCount} prior high-risk case(s)`,
    });
  }

  if (reputationSignals.length === 0) {
    return tier1;
  }

  const nextHeuristicSignals: EvidenceHeuristicSignalJson[] = [
    ...tier1.evidenceBundle.heuristicSignals,
    ...reputationSignals,
  ];
  const maxUrlScore = tier1.evidenceBundle.urls.reduce(
    (max, item) => Math.max(max, item.riskScore),
    0
  );
  const qrScore = reconstructQrScore(tier1.evidenceBundle);
  const fusedScore = computeNoisyOrRiskScore([
    maxUrlScore,
    qrScore,
    ...nextHeuristicSignals.map((sig) => sig.weight),
  ]);

  const nextScore = Math.max(tier1.riskScore, Math.min(fusedScore, 79));
  const nextVerdict = maxVerdict(tier1.verdict, verdictFromScore(nextScore));

  return {
    ...tier1,
    riskScore: nextScore,
    verdict: nextVerdict,
    evidenceBundle: {
      ...tier1.evidenceBundle,
      heuristicSignals: nextHeuristicSignals,
    },
  };
}

export interface SemanticMatchFusionInput {
  matches: ReadonlyArray<{
    id: string;
    group: string;
    snippet: string;
    similarity: number;
  }>;
  maxSimilarity: number;
  weight: number;
}

/**
 * Pure Tier 1 semantic script fusion over quantized Gemini embeddings:
 * - Adds `SEMANTIC_SCAM_SCRIPT_MATCH` (`category: "semantic_match"`) fused via Noisy-OR.
 * - Enforces hard ceiling `79` (`COOLING_OFF`) so semantic embedding alone never triggers `BLOCK`.
 * - Enforces monotonic floor (`>= tier1.riskScore` and `>= tier1.verdict`) so Tier 1 is never weakened.
 */
export function applySemanticMatch(
  tier1: Tier1ScanResult,
  matchResult: SemanticMatchFusionInput | null | undefined
): Tier1ScanResult {
  if (
    !matchResult ||
    !Number.isFinite(matchResult.weight) ||
    matchResult.weight <= 0 ||
    matchResult.matches.length === 0
  ) {
    return tier1;
  }

  const effectiveWeight = Math.min(55, Math.max(0, Math.round(matchResult.weight)));
  if (effectiveWeight <= 0) {
    return tier1;
  }

  const topMatch = matchResult.matches[0]!;
  const simPercent = Math.round(
    Math.max(0, Math.min(1, matchResult.maxSimilarity)) * 100
  );
  const semanticSignal: EvidenceHeuristicSignalJson = {
    code: "SEMANTIC_SCAM_SCRIPT_MATCH",
    category: "semantic_match",
    weight: effectiveWeight,
    detail: `Semantic similarity ${simPercent}% to known ${topMatch.group} scam script (${topMatch.id})`,
  };

  const nextHeuristicSignals: EvidenceHeuristicSignalJson[] = [
    ...tier1.evidenceBundle.heuristicSignals,
    semanticSignal,
  ];
  const maxUrlScore = tier1.evidenceBundle.urls.reduce(
    (max, item) => Math.max(max, item.riskScore),
    0
  );
  const qrScore = reconstructQrScore(tier1.evidenceBundle);
  const fusedScore = computeNoisyOrRiskScore([
    maxUrlScore,
    qrScore,
    ...nextHeuristicSignals.map((sig) => sig.weight),
  ]);

  const nextScore = Math.max(tier1.riskScore, Math.min(fusedScore, 79));
  const nextVerdict = maxVerdict(tier1.verdict, verdictFromScore(nextScore));

  return {
    ...tier1,
    riskScore: nextScore,
    verdict: nextVerdict,
    evidenceBundle: {
      ...tier1.evidenceBundle,
      heuristicSignals: nextHeuristicSignals,
    },
  };
}
