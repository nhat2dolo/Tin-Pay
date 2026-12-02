import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeWithGeminiCircuitBreaker } from "@/lib/core/gemini-analyzer";
import {
  maskEmail,
  maskPersonName,
  maskPiiText,
} from "@/lib/core/prompt-guard";
import {
  checkRuleSafety,
  maxActionForPattern,
} from "@/lib/core/rule-safety";
import {
  deobfuscateFolded,
  evaluateTier1Scan,
  foldVietnamese,
} from "@/lib/core/rule-engine";
import { analyzeUrl } from "@/lib/core/url-forensics";
import { parseWalletPipeQr } from "@/lib/core/wallet-qr";
import { buildSeedDataset } from "@/lib/db/seed-data";
import { runHistoricalBacktest } from "@/lib/core/backtest";

const { mockGenerateContent } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
    };
  },
  ThinkingLevel: {
    THINKING_LEVEL_UNSPECIFIED: "THINKING_LEVEL_UNSPECIFIED",
    MINIMAL: "MINIMAL",
    LOW: "LOW",
    MEDIUM: "MEDIUM",
    HIGH: "HIGH",
  },
}));

function scan(input: Parameters<typeof evaluateTier1Scan>[0]) {
  return evaluateTier1Scan({ activeRules: [], locale: "vi", ...input });
}

function signalCodes(result: ReturnType<typeof evaluateTier1Scan>): string[] {
  return result.evidenceBundle.heuristicSignals.map((s) => s.code);
}

describe("Slice 5 - Rule safety rails (server-side approve guard)", () => {
  it("rejects public suffixes, official/benign domains and keywords that overlap them", () => {
    expect(
      checkRuleSafety({ patternType: "domain", patternValue: "com.vn", action: "BLOCK" })
    ).toMatchObject({ ok: false, errorCode: "RULE_TOO_BROAD" });
    expect(
      checkRuleSafety({ patternType: "domain", patternValue: "momo.vn", action: "BLOCK" })
    ).toMatchObject({ ok: false, errorCode: "OFFICIAL_DOMAIN_PROTECTED" });
    expect(
      checkRuleSafety({ patternType: "domain", patternValue: "vnexpress.net", action: "BLOCK" })
    ).toMatchObject({ ok: false, errorCode: "OFFICIAL_DOMAIN_PROTECTED" });
    expect(
      checkRuleSafety({ patternType: "domain", patternValue: "evil-vneid.top", action: "BLOCK" })
    ).toEqual({ ok: true });

    expect(
      checkRuleSafety({ patternType: "domain_keyword", patternValue: "shop", action: "BLOCK" })
    ).toMatchObject({ ok: false, errorCode: "KEYWORD_MATCHES_OFFICIAL_DOMAIN" });
    expect(
      checkRuleSafety({ patternType: "domain_keyword", patternValue: "vneid-capnhat", action: "BLOCK" })
    ).toEqual({ ok: true });
  });

  it("caps action by pattern type and blocks non-enforceable or generic patterns", () => {
    expect(maxActionForPattern("bank_bin")).toBe("WARN");
    expect(maxActionForPattern("scam_pattern")).toBe("COOLING_OFF");
    expect(maxActionForPattern("bank_account_hmac")).toBe("BLOCK");

    expect(
      checkRuleSafety({ patternType: "bank_bin", patternValue: "970422", action: "BLOCK" })
    ).toMatchObject({ ok: false, errorCode: "ACTION_TOO_STRICT_FOR_PATTERN", maxAction: "WARN" });
    expect(
      checkRuleSafety({ patternType: "bank_bin", patternValue: "970422", action: "WARN" })
    ).toEqual({ ok: true });

    expect(
      checkRuleSafety({ patternType: "scam_pattern", patternValue: "urgency_pressure", action: "COOLING_OFF" })
    ).toMatchObject({ ok: false, errorCode: "SCAM_PATTERN_NOT_ENFORCEABLE" });
    expect(
      checkRuleSafety({ patternType: "scam_pattern", patternValue: "fake_shipper_fee", action: "BLOCK" })
    ).toMatchObject({ ok: false, errorCode: "ACTION_TOO_STRICT_FOR_PATTERN" });
    expect(
      checkRuleSafety({ patternType: "scam_pattern", patternValue: "fake_shipper_fee", action: "COOLING_OFF" })
    ).toEqual({ ok: true });

    expect(
      checkRuleSafety({ patternType: "qr_purpose_keyword", patternValue: "chuyen tien", action: "BLOCK" })
    ).toMatchObject({ ok: false, errorCode: "PATTERN_VALUE_TOO_GENERIC" });
    expect(
      checkRuleSafety({ patternType: "qr_purpose_keyword", patternValue: "huy the hoi vien", action: "BLOCK" })
    ).toEqual({ ok: true });
  });

  it("makes the larger clean corpus expose broad rules as false positives", () => {
    const seed = buildSeedDataset();
    expect(seed.transactions.filter((t) => !t.isScam).length).toBeGreaterThanOrEqual(50);

    for (const [patternType, patternValue] of [
      ["domain_keyword", "shop"],
      ["domain", "momo.vn"],
      ["qr_purpose_keyword", "chuyen tien"],
    ] as const) {
      const report = runHistoricalBacktest(
        { patternType, patternValue, action: "BLOCK" },
        seed.transactions,
        { existingActiveRules: [] }
      );
      expect(report.falsePositives).toBeGreaterThan(0);
    }

    const targeted = runHistoricalBacktest(
      { patternType: "domain", patternValue: "vneid-capnhat.top", action: "BLOCK" },
      seed.transactions,
      { existingActiveRules: [] }
    );
    expect(targeted.falsePositives).toBe(0);
  });
});

describe("Slice 5 - URL forensics false positives on well-known Vietnamese sites", () => {
  it("does not flag popular news/retail sites but still flags look-alikes", () => {
    for (const url of [
      "https://vnexpress.net/the-gioi",
      "https://baochinhphu.vn/tin-tuc",
      "https://viettelstore.vn/dien-thoai",
      "https://shopeefood.vn",
      "https://cand.com.vn/an-ninh",
    ]) {
      const result = analyzeUrl(url);
      expect(result.riskScore, url).toBe(0);
      expect(scan({ urls: [url] }).verdict, url).toBe("ALLOW");
    }

    for (const url of [
      "https://vneid-capnhat.top/app.apk",
      "https://shopee-uudai.xyz",
      "https://jtexpres.vn/track",
      "https://viettelstore-vn.top",
    ]) {
      expect(scan({ urls: [url] }).verdict, url).not.toBe("ALLOW");
    }
  });
});

describe("Slice 5 - QR payload classification", () => {
  const MOMO_PIPE_QR =
    "2|99|0900000001|NGUYEN VAN TEST||0|0|50000|chuyen tien an trua|transfer_myqr";

  it("parses a MoMo-style personal pipe QR without leaking name/e-mail", () => {
    const parsed = parseWalletPipeQr(MOMO_PIPE_QR);
    expect(parsed).toEqual({
      provider: "momo_personal",
      phone: "0900000001",
      amountVnd: 50000,
      note: "chuyen tien an trua",
    });
    expect(JSON.stringify(parsed)).not.toContain("NGUYEN");
    expect(parseWalletPipeQr("hello|world")).toBeNull();
    expect(parseWalletPipeQr("2|99|12345|x|y|0|0|1|n|transfer_myqr")).toBeNull();
  });

  it("scores a wallet pipe QR as clean, extracts the phone IOC and still detects amount mismatch", () => {
    const ok = scan({ rawQrPayload: MOMO_PIPE_QR, amountVnd: 50000 });
    expect(ok.verdict).toBe("ALLOW");
    expect(ok.riskScore).toBe(0);
    expect(ok.iocs.some((i) => i.entityType === "phone" && i.entityDisplay === "090****001")).toBe(true);
    expect(JSON.stringify(ok.iocs)).not.toContain("0900000001");

    const mismatch = scan({
      rawQrPayload: "2|99|0900000001|NGUYEN VAN TEST||0|0|5000000|chuyen tien|transfer_myqr",
      amountVnd: 50000,
    });
    expect(signalCodes(mismatch)).toContain("AMOUNT_MISMATCH_QR_VS_CHECKOUT");
    expect(mismatch.verdict).not.toBe("ALLOW");
  });

  it("keeps the CRC penalty for tampered EMVCo payloads but not for non-payment QR text", () => {
    const tampered = scan({
      rawQrPayload:
        "00020101021138570010A00000072701270006970436011300110099887760208QRIBFTTA530370454061200005802VN62210817Chia tien an trua6304FFFF",
    });
    expect(tampered.verdict).not.toBe("ALLOW");
    expect(tampered.riskScore).toBeGreaterThanOrEqual(45);

    const wifi = scan({ rawQrPayload: "WIFI:S:Cafe;T:WPA;P:12345678;;" });
    expect(wifi.verdict).toBe("ALLOW");
    expect(signalCodes(wifi)).toContain("NON_PAYMENT_QR_PAYLOAD");
  });
});

describe("Slice 5 - Typology coverage and obfuscation resistance", () => {
  it("detects credential, investment, loan-fee, prize-fee and mule-recruitment scripts", () => {
    const cases: Array<[string, string]> = [
      [
        "OTP_CREDENTIAL_REQUEST",
        "Nhân viên hỗ trợ MoMo thông báo tài khoản sắp bị khóa. Vui lòng cung cấp mã OTP vừa gửi về điện thoại để xác thực.",
      ],
      [
        "INVESTMENT_GUARANTEED_RETURN",
        "Nhóm VIP đầu tư chứng khoán quốc tế cam kết lợi nhuận 30% mỗi tháng, nạp tối thiểu 5 triệu vào sàn qua tài khoản này.",
      ],
      [
        "LOAN_ADVANCE_FEE",
        "Để giải ngân khoản vay 50 triệu, anh cần chuyển 2 triệu phí bảo hiểm khoản vay vào tài khoản này.",
      ],
      [
        "PRIZE_FEE_SCAM",
        "Chúc mừng bạn trúng thưởng iPhone 16. Vui lòng nộp 500.000 phí vận chuyển để nhận quà.",
      ],
      [
        "MULE_ACCOUNT_RENTAL",
        "Cần thuê tài khoản ngân hàng cá nhân, hoa hồng 3 triệu mỗi tháng, nhận ngay.",
      ],
    ];

    for (const [code, text] of cases) {
      const result = scan({ text });
      expect(signalCodes(result), code).toContain(code);
      expect(result.verdict, code).not.toBe("ALLOW");
    }
  });

  it("does not flag warnings about OTP, loan ads, market news or ordinary chats", () => {
    for (const text of [
      "Tuyệt đối không cung cấp mã OTP cho bất kỳ ai, kể cả nhân viên ngân hàng.",
      "Ma OTP cua Quy khach la 482913. Khong chia se ma OTP cho bat ky ai. Hieu luc 5 phut.",
      "Vay 50 triệu đồng, lãi suất thấp, phí dịch vụ minh bạch, giải ngân trong ngày.",
      "Thị trường chứng khoán quốc tế hôm nay tăng 1,2% so với phiên trước.",
      "Chuyển giúp mình 150k tiền cơm trưa nhé",
      "Chúc mừng bạn trúng thưởng, voucher đã được cộng vào ví tại ứng dụng chính thức.",
      "Công ty cần tuyển nhân viên kế toán, mở tài khoản ngân hàng để nhận lương, thu nhập 12 triệu mỗi tháng.",
    ]) {
      const result = scan({ text });
      expect(result.verdict, text).toBe("ALLOW");
      expect(result.riskScore, text).toBe(0);
    }
  });

  it("de-obfuscates separator and leet tricks as an additional heuristic variant", () => {
    const folded = foldVietnamese("C.o.n.g a.n yeu cau ban ch.uyen t.ien vao tai kh0an t4m giu");
    expect(deobfuscateFolded(folded)).toBe("cong an yeu cau ban chuyen tien vao tai khoan tam giu");
    expect(deobfuscateFolded("5.000.000 dong")).toBe("5000000 dong");

    const result = scan({
      text: "C.o.n.g a.n yeu cau ban ch.uyen t.ien vao tai kh0an t4m giu de xac minh",
    });
    expect(signalCodes(result)).toContain("IMPERSONATION_POLICE_VNEID");
    expect(result.verdict).not.toBe("ALLOW");

    // URLs and amounts keep matching their own rules because the original variant is always tested too.
    const apk = scan({ text: "Tai file vneid-capnhat.top/vneid.apk de cap nhat dinh danh VneID cong an" });
    expect(apk.verdict).not.toBe("ALLOW");
  });
});

describe("Slice 5 - PII masking additions", () => {
  it("masks e-mails and names without breaking URL userinfo analysis or VND amounts", () => {
    expect(maskEmail("an.nguyen@gmail.com")).toBe("a***@gmail.com");
    expect(maskPiiText("Lien he an.nguyen@gmail.com nhe")).toBe("Lien he a***@gmail.com nhe");
    expect(maskPiiText("https://bank.vn@evil.xyz/login")).toContain("bank.vn@evil.xyz");

    expect(maskPiiText("Chuyen khoan 50000000 tien dat coc")).toContain("50000000");
    expect(maskPiiText("So tien 5.000.000 dong")).toContain("5.000.000");
    expect(maskPiiText("STK 1903123456789 tai TCB")).toContain("****6789");
    expect(maskPiiText("STK 1903123456789 tai TCB")).not.toContain("1903123456789");

    expect(maskPersonName("NGUYEN VAN AN")).toBe("N*** V** A*");
    expect(maskPersonName(null)).toBeNull();
    expect(maskPersonName("   ")).toBeNull();
  });
});

describe("Slice 5 - Gemini merge consistency and honest fallback copy", () => {
  const ORIGINAL_KEY = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    mockGenerateContent.mockReset();
    process.env.GEMINI_API_KEY = "fake-gemini-key-for-unit-tests";
  });

  afterEach(() => {
    const envMap = process.env as Record<string, string | undefined>;
    if (ORIGINAL_KEY === undefined) {
      delete envMap.GEMINI_API_KEY;
    } else {
      envMap.GEMINI_API_KEY = ORIGINAL_KEY;
    }
  });

  function geminiJson(overrides: Record<string, unknown>) {
    return {
      text: JSON.stringify({
        riskScore: 5,
        verdict: "ALLOW",
        explanationVi: "Giao dịch bình thường.",
        explanationEn: "Looks normal.",
        manipulationTacticsVi: [],
        manipulationTacticsEn: [],
        extractedRecipientName: null,
        extractedChatSummaryVi: null,
        extractedChatSummaryEn: null,
        scamCategory: "none",
        reverseQuestionsVi: ["Câu 1?", "Câu 2?", "Câu 3?"],
        reverseQuestionsEn: ["Q1?", "Q2?", "Q3?"],
        ...overrides,
      }),
    };
  }

  const tier1Clean = () => scan({ text: "Gửi bạn tiền cơm trưa nhé" });

  it("floors an ALLOW that names a scam category or tactics at WARN, never lowering anything", async () => {
    mockGenerateContent.mockResolvedValue(
      geminiJson({ scamCategory: "credential_phishing", manipulationTacticsVi: ["Hỏi OTP"], manipulationTacticsEn: ["Asks OTP"] })
    );
    const result = await analyzeWithGeminiCircuitBreaker({
      tier1: tier1Clean(),
      rawText: "Gửi bạn tiền cơm trưa nhé",
      locale: "vi",
    });
    expect(result.verdict).toBe("WARN");
    expect(result.riskScore).toBeGreaterThanOrEqual(25);
    expect(result.iocs.some((i) => i.entityType === "scam_pattern" && i.entityDisplay === "credential_phishing")).toBe(true);
  });

  it("floors at WARN when the model reports a prompt-injection attempt, and stays ALLOW otherwise", async () => {
    mockGenerateContent.mockResolvedValueOnce(geminiJson({ injectionAttemptDetected: true }));
    const flagged = await analyzeWithGeminiCircuitBreaker({
      tier1: tier1Clean(),
      rawText: "Gửi bạn tiền cơm trưa nhé",
      locale: "vi",
    });
    expect(flagged.verdict).toBe("WARN");

    mockGenerateContent.mockResolvedValueOnce(geminiJson({ injectionAttemptDetected: false }));
    const clean = await analyzeWithGeminiCircuitBreaker({
      tier1: tier1Clean(),
      rawText: "Gửi bạn tiền cơm trưa nhé",
      locale: "vi",
    });
    expect(clean.verdict).toBe("ALLOW");
  });

  it("does not claim 'no anomalies' when Tier 2 is unavailable", async () => {
    mockGenerateContent.mockRejectedValue(new Error("boom"));
    const result = await analyzeWithGeminiCircuitBreaker({
      tier1: tier1Clean(),
      rawText: "Gửi bạn tiền cơm trưa nhé",
      locale: "vi",
    });
    expect(result.fallbackMode).toBe("deterministic_tier1");
    expect(result.verdict).toBe("ALLOW");
    expect(result.explanationVi).toContain("tạm gián đoạn");
    expect(result.explanationVi).toContain("không có nghĩa là an toàn tuyệt đối");
    expect(result.explanationEn).toContain("not a guarantee");
  });
});
