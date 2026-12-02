import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as partnerCheckPost } from "@/app/api/v1/check/route";
import { DEMO_SCENARIOS } from "@/lib/client/demo-scenarios";
import { resetRateLimitStore } from "@/lib/core/rate-limit";
import { evaluateTier1Scan } from "@/lib/core/rule-engine";
import { buildVietQrPayload, parseVietQr } from "@/lib/core/vietqr";
import { getActiveFraudRules, persistScanCaseWithIocs } from "@/lib/db/queries";
import { getServerEnv } from "@/lib/env";
import nextConfig from "../next.config";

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

vi.mock("@/lib/db/queries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/queries")>();
  return {
    ...actual,
    getActiveFraudRules: vi.fn(),
    persistScanCaseWithIocs: vi.fn(),
  };
});

const TEST_PARTNER_KEY = "partner-test-key-0001-not-a-real-secret";
const ENV_KEYS = [
  "PARTNER_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_PRIMARY_MODEL",
  "GEMINI_FALLBACK_MODEL",
] as const;
const ORIGINAL_ENV: Record<string, string | undefined> = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);

function setEnv(key: (typeof ENV_KEYS)[number], value: string | undefined): void {
  const envMap = process.env as Record<string, string | undefined>;
  if (value === undefined) {
    delete envMap[key];
  } else {
    envMap[key] = value;
  }
}

function partnerRequest(
  body: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request("http://localhost/api/v1/check", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.50",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function authedRequest(body: unknown): Request {
  return partnerRequest(body, { "x-api-key": TEST_PARTNER_KEY });
}

function makeGeminiResponse() {
  return {
    text: JSON.stringify({
      riskScore: 72,
      verdict: "COOLING_OFF",
      explanationVi: "Đối tượng tạo áp lực chuyển tiền trong 15 phút.",
      explanationEn: "The sender creates a 15-minute urgency trap.",
      manipulationTacticsVi: ["Tạo áp lực thời gian"],
      manipulationTacticsEn: ["Urgency pressure"],
      extractedRecipientName: null,
      extractedChatSummaryVi: null,
      extractedChatSummaryEn: null,
      scamCategory: "fake_shipper_fee",
      reverseQuestionsVi: ["Câu hỏi 1?", "Câu hỏi 2?", "Câu hỏi 3?"],
      reverseQuestionsEn: ["Question 1?", "Question 2?", "Question 3?"],
    }),
  };
}

beforeEach(() => {
  resetRateLimitStore();
  mockGenerateContent.mockReset();
  vi.mocked(getActiveFraudRules).mockReset().mockResolvedValue([]);
  vi.mocked(persistScanCaseWithIocs).mockReset();

  setEnv("PARTNER_API_KEY", TEST_PARTNER_KEY);
  setEnv("GEMINI_API_KEY", "fake-gemini-key-for-unit-tests");
  setEnv("GEMINI_PRIMARY_MODEL", "gemini-3.5-flash-lite");
  setEnv("GEMINI_FALLBACK_MODEL", "gemini-3.1-flash-lite");
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    setEnv(key, ORIGINAL_ENV[key]);
  }
  vi.restoreAllMocks();
});

describe("Slice 5F — parseVietQr wallet provider detection (MoMo / ZaloPay)", () => {
  it("detects momo for BIN 970454 + account prefix 99MM (case-insensitive)", () => {
    const upper = parseVietQr(
      buildVietQrPayload({
        bin: "970454",
        accountNumber: "99MM24123456789",
        amountVnd: 50_000,
      })
    );
    expect(upper.isValid).toBe(true);
    expect(upper.walletProvider).toBe("momo");
    expect(upper.referenceLabel).toBeNull();

    const lower = parseVietQr(
      buildVietQrPayload({ bin: "970454", accountNumber: "99mm24123456789" })
    );
    expect(lower.walletProvider).toBe("momo");
  });

  it("detects momo for BIN 970454 + Tag 62.05 Reference Label starting with MOMOW2W", () => {
    const parsed = parseVietQr(
      buildVietQrPayload({
        bin: "970454",
        accountNumber: "0912345678901",
        referenceLabel: "MOMOW2W0912345678",
        purpose: "Chia tien an trua",
      })
    );
    expect(parsed.isValid).toBe(true);
    expect(parsed.referenceLabel).toBe("MOMOW2W0912345678");
    expect(parsed.purpose).toBe("Chia tien an trua");
    expect(parsed.walletProvider).toBe("momo");
  });

  it("detects zalopay for BIN 970454 + account prefix 99ZP (case-insensitive)", () => {
    const upper = parseVietQr(
      buildVietQrPayload({ bin: "970454", accountNumber: "99ZP0987654321" })
    );
    expect(upper.walletProvider).toBe("zalopay");

    const lower = parseVietQr(
      buildVietQrPayload({ bin: "970454", accountNumber: "99zp0987654321" })
    );
    expect(lower.walletProvider).toBe("zalopay");
  });

  it("returns null for ordinary VCB / MB accounts and for lookalike prefixes on other BINs", () => {
    const vcb = parseVietQr(
      buildVietQrPayload({ bin: "970436", accountNumber: "0011004567890" })
    );
    const mb = parseVietQr(
      buildVietQrPayload({ bin: "970422", accountNumber: "8800112233" })
    );
    const vcbLookalike = parseVietQr(
      buildVietQrPayload({
        bin: "970436",
        accountNumber: "99MM24123456789",
        referenceLabel: "MOMOW2W0912345678",
      })
    );
    const bvbankPlain = parseVietQr(
      buildVietQrPayload({ bin: "970454", accountNumber: "1234567890" })
    );

    for (const parsed of [vcb, mb, vcbLookalike, bvbankPlain]) {
      expect(parsed.isValid).toBe(true);
      expect(parsed.walletProvider).toBeNull();
    }
  });

  it("keeps referenceLabel/walletProvider null on invalid payloads and when Tag 62 has no sub-tag 05", () => {
    const invalid = parseVietQr("not-a-vietqr");
    expect(invalid.isValid).toBe(false);
    expect(invalid.referenceLabel).toBeNull();
    expect(invalid.walletProvider).toBeNull();

    const purposeOnly = parseVietQr(
      buildVietQrPayload({
        bin: "970436",
        accountNumber: "0011004567890",
        purpose: "Thanh toan",
      })
    );
    expect(purposeOnly.referenceLabel).toBeNull();
    expect(purposeOnly.purpose).toBe("Thanh toan");
  });

  it("builds Tag 62 byte-identically to before when referenceLabel is omitted", () => {
    const payload = buildVietQrPayload({
      bin: "970436",
      accountNumber: "0011004567890",
      purpose: "Thanh toan",
    });
    expect(payload).toContain("62140810Thanh toan");
    expect(payload).not.toContain("0510");
  });
});

describe("Slice 5F — getServerEnv PARTNER_API_KEY & GEMINI_DAILY_CAP", () => {
  it("parses both optional variables and normalizes blanks to undefined", () => {
    const parsed = getServerEnv({
      PARTNER_API_KEY: "  partner-key  ",
      GEMINI_DAILY_CAP: " 450 ",
    });
    expect(parsed.PARTNER_API_KEY).toBe("partner-key");
    expect(parsed.GEMINI_DAILY_CAP).toBe(450);

    const blank = getServerEnv({ PARTNER_API_KEY: "   ", GEMINI_DAILY_CAP: "" });
    expect(blank.PARTNER_API_KEY).toBeUndefined();
    expect(blank.GEMINI_DAILY_CAP).toBeUndefined();

    const unset = getServerEnv({});
    expect(unset.PARTNER_API_KEY).toBeUndefined();
    expect(unset.GEMINI_DAILY_CAP).toBeUndefined();
  });

  it("fails closed on invalid GEMINI_DAILY_CAP values", () => {
    for (const bad of ["0", "-5", "1.5", "abc", "100001"]) {
      expect(() => getServerEnv({ GEMINI_DAILY_CAP: bad })).toThrow();
    }
    expect(getServerEnv({ GEMINI_DAILY_CAP: "100000" }).GEMINI_DAILY_CAP).toBe(
      100_000
    );
  });
});

describe("Slice 5F — POST /api/v1/check Partner API", () => {
  it("returns 503 PARTNER_API_UNCONFIGURED (fail-closed) when PARTNER_API_KEY is not set", async () => {
    setEnv("PARTNER_API_KEY", undefined);

    const res = await partnerCheckPost(
      partnerRequest({ text: "hello" }, { "x-api-key": TEST_PARTNER_KEY })
    );

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "PARTNER_API_UNCONFIGURED" });
    expect(getActiveFraudRules).not.toHaveBeenCalled();
  });

  it("returns 401 UNAUTHORIZED for a wrong or missing x-api-key", async () => {
    const wrong = await partnerCheckPost(
      partnerRequest({ text: "hello" }, { "x-api-key": "wrong-key" })
    );
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("cache-control")).toBe("no-store");
    expect(await wrong.json()).toEqual({ error: "UNAUTHORIZED" });

    const missing = await partnerCheckPost(partnerRequest({ text: "hello" }));
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({ error: "UNAUTHORIZED" });

    expect(getActiveFraudRules).not.toHaveBeenCalled();
  });

  it("catches an .apk link in fast Tier 1 mode without calling Gemini or persisting a case", async () => {
    const res = await partnerCheckPost(
      authedRequest({
        text: "Cap nhat VNeID ngay tai link nay",
        urls: ["https://vneid-capnhat.top/vneid.apk"],
        includeAi: false,
      })
    );
    const body = (await res.json()) as {
      verdict: string;
      riskScore: number;
      signals: string[];
      walletProvider: string | null;
      vietqrSummary: unknown;
      matchedRuleIds: string[];
      latencyMs: number;
      fallbackMode: string;
      reverseQuestions: string[];
      rulesUnavailable: boolean;
    };

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body.verdict).toBe("BLOCK");
    expect(body.riskScore).toBeGreaterThanOrEqual(80);
    expect(body.signals).toContain("APK_MALWARE_DOWNLOAD");
    expect(body.walletProvider).toBeNull();
    expect(body.vietqrSummary).toBeNull();
    expect(body.matchedRuleIds).toEqual([]);
    expect(body.latencyMs).toBeGreaterThanOrEqual(1);
    expect(body.fallbackMode).toBe("deterministic_tier1");
    expect(body.reverseQuestions).toHaveLength(3);
    expect(body.rulesUnavailable).toBe(false);

    expect(mockGenerateContent).not.toHaveBeenCalled();
    expect(persistScanCaseWithIocs).not.toHaveBeenCalled();
    expect(getActiveFraudRules).toHaveBeenCalledTimes(1);
  });

  it("returns ALLOW for a clean VCB transfer and never leaks the raw account number", async () => {
    const clean = DEMO_SCENARIOS.find((d) => d.id === "clean-lunch-split")!;

    const res = await partnerCheckPost(
      authedRequest({
        rawQrPayload: clean.rawQrPayload,
        text: clean.text,
        amountVnd: clean.amountVnd,
        locale: "vi",
      })
    );
    const raw = await res.text();
    const body = JSON.parse(raw) as {
      verdict: string;
      walletProvider: string | null;
      vietqrSummary: {
        isValid: boolean;
        bankShortName: string | null;
        accountDisplayMasked: string | null;
        amountVnd: number | null;
      } | null;
    };

    expect(res.status).toBe(200);
    expect(body.verdict).toBe("ALLOW");
    expect(body.walletProvider).toBeNull();
    expect(body.vietqrSummary?.isValid).toBe(true);
    expect(body.vietqrSummary?.bankShortName).toBe("VCB");
    expect(body.vietqrSummary?.amountVnd).toBe(120_000);
    expect(raw).not.toContain("0011004567890");
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it("reports walletProvider momo / zalopay and a masked vietqrSummary", async () => {
    const momoQr = buildVietQrPayload({
      bin: "970454",
      accountNumber: "99MM24123456789",
      amountVnd: 50_000,
      referenceLabel: "MOMOW2W0912345678",
    });
    const zaloQr = buildVietQrPayload({
      bin: "970454",
      accountNumber: "99ZP0987654321",
      amountVnd: 50_000,
    });

    const momoRes = await partnerCheckPost(
      authedRequest({ rawQrPayload: momoQr, amountVnd: 50_000 })
    );
    const momoRaw = await momoRes.text();
    const momoBody = JSON.parse(momoRaw) as {
      walletProvider: string | null;
      vietqrSummary: { bankBin: string | null; accountDisplayMasked: string | null };
    };
    expect(momoRes.status).toBe(200);
    expect(momoBody.walletProvider).toBe("momo");
    expect(momoBody.vietqrSummary.bankBin).toBe("970454");
    expect(momoBody.vietqrSummary.accountDisplayMasked).toBeTruthy();
    expect(momoRaw).not.toContain("99MM24123456789");

    const zaloRes = await partnerCheckPost(
      authedRequest({ rawQrPayload: zaloQr, amountVnd: 50_000 })
    );
    expect(((await zaloRes.json()) as { walletProvider: string }).walletProvider).toBe(
      "zalopay"
    );
  });

  it("calls the Gemini circuit breaker only when includeAi is true", async () => {
    mockGenerateContent.mockResolvedValue(makeGeminiResponse());
    const payload = {
      text: "Shipper bao dong phi huy the hoi vien trong 15 phut",
      locale: "en",
    };

    const fast = await partnerCheckPost(authedRequest(payload));
    expect(fast.status).toBe(200);
    expect(((await fast.json()) as { fallbackMode: string }).fallbackMode).toBe(
      "deterministic_tier1"
    );
    expect(mockGenerateContent).not.toHaveBeenCalled();

    const ai = await partnerCheckPost(
      authedRequest({ ...payload, includeAi: true })
    );
    const aiBody = (await ai.json()) as {
      fallbackMode: string;
      verdict: string;
      reverseQuestions: string[];
    };
    expect(ai.status).toBe(200);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(aiBody.fallbackMode).toBe("none");
    expect(aiBody.reverseQuestions).toEqual([
      "Question 1?",
      "Question 2?",
      "Question 3?",
    ]);
    expect(persistScanCaseWithIocs).not.toHaveBeenCalled();
  });

  it("still answers 200 with rulesUnavailable=true when the rules query fails", async () => {
    vi.mocked(getActiveFraudRules).mockRejectedValueOnce(new Error("db down"));

    const res = await partnerCheckPost(authedRequest({ text: "Gui ban tien com" }));
    const body = (await res.json()) as { rulesUnavailable: boolean; verdict: string };

    expect(res.status).toBe(200);
    expect(body.rulesUnavailable).toBe(true);
    expect(body.verdict).toBe("ALLOW");
  });

  it("validates the body: invalid JSON, wrong types and empty scans return 400", async () => {
    const badJson = await partnerCheckPost(authedRequest("{not json"));
    expect(badJson.status).toBe(400);
    expect(await badJson.json()).toEqual({ error: "INVALID_JSON" });

    const badType = await partnerCheckPost(
      authedRequest({ text: "hello", includeAi: "yes" })
    );
    const badTypeBody = (await badType.json()) as {
      error: string;
      issues: Array<{ path: string }>;
    };
    expect(badType.status).toBe(400);
    expect(badTypeBody.error).toBe("INVALID_INPUT");
    expect(badTypeBody.issues.map((i) => i.path)).toContain("includeAi");

    const empty = await partnerCheckPost(authedRequest({ locale: "vi" }));
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ error: "EMPTY_SCAN_INPUT" });
  });

  it("rate limits to 30 requests per minute per IP with 429 + Retry-After", async () => {
    for (let i = 0; i < 30; i += 1) {
      const ok = await partnerCheckPost(authedRequest({ text: "Gui ban tien com" }));
      expect(ok.status).toBe(200);
    }

    const limited = await partnerCheckPost(
      authedRequest({ text: "Gui ban tien com" })
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("cache-control")).toBe("no-store");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(await limited.json()).toEqual({ error: "RATE_LIMIT_EXCEEDED" });
  });
});

describe("Slice 5F — next.config headers (CSP + WASM cache) and Demo #3", () => {
  it("keeps the full security header set with 'wasm-unsafe-eval' and caches /wasm/:path* immutably", async () => {
    const entries = (await nextConfig.headers?.()) ?? [];

    const globalEntry = entries.find((entry) => entry.source === "/(.*)");
    expect(globalEntry).toBeDefined();
    const globalHeaders = Object.fromEntries(
      globalEntry!.headers.map((h) => [h.key, h.value])
    );
    expect(Object.keys(globalHeaders)).toEqual(
      expect.arrayContaining([
        "X-Content-Type-Options",
        "X-Frame-Options",
        "Referrer-Policy",
        "Permissions-Policy",
        "Content-Security-Policy",
      ])
    );
    const csp = globalHeaders["Content-Security-Policy"];
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("frame-ancestors 'none'");

    const wasmEntry = entries.find((entry) => entry.source === "/wasm/:path*");
    expect(wasmEntry).toBeDefined();
    expect(wasmEntry!.headers).toContainEqual({
      key: "Cache-Control",
      value: "public, max-age=31536000, immutable",
    });
  });

  it("scores Demo #3 (scam-ctv-task) as COOLING_OFF with 15-minute time pressure", () => {
    const demo = DEMO_SCENARIOS.find((d) => d.id === "scam-ctv-task")!;
    expect(demo.expectedBadge).toBe("COOLING_OFF");
    expect(demo.text).toContain("trong 15 phút nếu không sẽ mất toàn bộ vốn");

    const result = evaluateTier1Scan({
      rawQrPayload: demo.rawQrPayload,
      text: demo.text,
      urls: demo.urls,
      amountVnd: demo.amountVnd,
      locale: "vi",
    });
    expect(result.verdict).toBe("COOLING_OFF");
    expect(result.evidenceBundle.heuristicSignals.map((s) => s.code)).toEqual(
      expect.arrayContaining(["TASK_SCAM_CTV", "URGENCY_PRESSURE"])
    );
  });
});
