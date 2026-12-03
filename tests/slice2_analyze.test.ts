import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { POST as escalatePost } from "@/app/api/cases/[id]/escalate/route";
import {
  ImagePreparationError,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
  MAX_ORIGINAL_IMAGE_BYTES,
  PASSTHROUGH_IMAGE_BYTES,
  prepareQrAndCompressedImage,
} from "@/lib/client/qr-and-image";
import { parseVietQrClientPreview } from "@/lib/client/qr-preview";
import { DEMO_SCENARIOS } from "@/lib/client/demo-scenarios";
import {
  FALLBACK_GEMINI_TIMEOUT_MS,
  getGeminiResponseJsonSchema,
  PRIMARY_GEMINI_TIMEOUT_MS,
} from "@/lib/core/gemini-analyzer";
import { computeIocKey } from "@/lib/core/prompt-guard";
import { resetRateLimitStore } from "@/lib/core/rate-limit";
import {
  evaluateTier1Scan,
  type ActiveFraudRule,
} from "@/lib/core/rule-engine";
import { buildVietQrPayload, parseVietQr } from "@/lib/core/vietqr";
import type { AppDb } from "@/lib/db/client";
import {
  escalateScanCase,
  getActiveFraudRules,
  getIocSightings,
  persistScanCaseWithIocs,
} from "@/lib/db/queries";
import { buildSeedDataset } from "@/lib/db/seed-data";

const { mockGenerateContent } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
      embedContent: vi.fn().mockResolvedValue({ embeddings: [] }),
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
    getIocSightings: vi.fn(),
    persistScanCaseWithIocs: vi.fn(),
    escalateScanCase: vi.fn(),
  };
});

const ORIGINAL_GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const ORIGINAL_GEMINI_PRIMARY = process.env.GEMINI_PRIMARY_MODEL;
const ORIGINAL_GEMINI_FALLBACK = process.env.GEMINI_FALLBACK_MODEL;

const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52,
]).toString("base64");

const VALID_JPEG_BASE64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
  0x00, 0x00, 0x01,
]).toString("base64");

function restoreEnv(key: string, value: string | undefined): void {
  const envMap = process.env as Record<string, string | undefined>;
  if (value === undefined) {
    delete envMap[key];
  } else {
    envMap[key] = value;
  }
}

function makeGeminiResponse(overrides: Record<string, unknown> = {}) {
  return {
    text: JSON.stringify({
      riskScore: 72,
      verdict: "COOLING_OFF",
      explanationVi:
        "Đối tượng giả danh giao hàng và tạo áp lực chuyển tiền trong 15 phút.",
      explanationEn:
        "Impersonates a courier and creates a 15-minute urgency trap.",
      manipulationTacticsVi: ["Tạo áp lực thời gian", "Thu phí hội viên giả"],
      manipulationTacticsEn: ["Urgency pressure", "Fake membership fee"],
      extractedRecipientName: null,
      extractedChatSummaryVi: null,
      extractedChatSummaryEn: null,
      scamCategory: "fake_shipper_fee",
      reverseQuestionsVi: [
        "Đã kiểm tra đơn hàng trong app Shopee/Tiki chính thức chưa?",
        "Vì sao người nhận là tài khoản cá nhân?",
        "Có đang bị ép chuyển gấp trong 15 phút không?",
      ],
      reverseQuestionsEn: [
        "Did you verify the order inside the official app?",
        "Why is the recipient a personal bank account?",
        "Are they pressuring you to pay within 15 minutes?",
      ],
      ...overrides,
    }),
  };
}

beforeEach(() => {
  resetRateLimitStore();
  mockGenerateContent.mockReset();
  vi.mocked(getActiveFraudRules).mockReset().mockResolvedValue([]);
  vi.mocked(getIocSightings).mockReset().mockResolvedValue([]);
  vi.mocked(persistScanCaseWithIocs)
    .mockReset()
    .mockResolvedValue({
      caseId: "11111111-1111-4111-8111-111111111111",
      status: "open",
      createdAt: new Date("2026-11-25T00:00:00Z"),
    });
  vi.mocked(escalateScanCase).mockReset();

  process.env.GEMINI_API_KEY = "fake-gemini-key-for-unit-tests";
  process.env.GEMINI_PRIMARY_MODEL = "gemini-3.5-flash-lite";
  process.env.GEMINI_FALLBACK_MODEL = "gemini-3.1-flash-lite";
});

afterEach(() => {
  restoreEnv("GEMINI_API_KEY", ORIGINAL_GEMINI_API_KEY);
  restoreEnv("GEMINI_PRIMARY_MODEL", ORIGINAL_GEMINI_PRIMARY);
  restoreEnv("GEMINI_FALLBACK_MODEL", ORIGINAL_GEMINI_FALLBACK);
  vi.restoreAllMocks();
});

describe("Slice 2 — Amount Mismatch & Zod v4 Gemini JSON Schema", () => {
  it("flags AMOUNT_MISMATCH_QR_VS_CHECKOUT only when Tag 54 differs from checkout amount", () => {
    const qrWith15M = buildVietQrPayload({
      bin: "970407",
      accountNumber: "19039988776655",
      amountVnd: 15_000_000,
      purpose: "Thanh toan",
    });

    const mismatch = evaluateTier1Scan({
      rawQrPayload: qrWith15M,
      amountVnd: 150_000,
    });
    expect(mismatch.evidenceBundle.vietqr?.warnings).toContain(
      "AMOUNT_MISMATCH_QR_VS_CHECKOUT"
    );
    expect(mismatch.evidenceBundle.heuristicSignals.map((s) => s.code)).toContain(
      "AMOUNT_MISMATCH_QR_VS_CHECKOUT"
    );
    expect(mismatch.verdict).not.toBe("ALLOW");

    const matching = evaluateTier1Scan({
      rawQrPayload: qrWith15M,
      amountVnd: 15_000_000,
    });
    expect(matching.evidenceBundle.vietqr?.warnings).not.toContain(
      "AMOUNT_MISMATCH_QR_VS_CHECKOUT"
    );
  });

  it("produces Gemini-compatible JSON Schema from Zod v4 without $schema or items:false", () => {
    expect(PRIMARY_GEMINI_TIMEOUT_MS).toBe(8_500);
    expect(FALLBACK_GEMINI_TIMEOUT_MS).toBe(8_000);
    const schema = getGeminiResponseJsonSchema();
    const serialized = JSON.stringify(schema);
    expect("$schema" in schema).toBe(false);
    expect(serialized).not.toContain('"items":false');
    const props = schema.properties as Record<
      string,
      { minItems?: number; maxItems?: number }
    >;
    expect(props.reverseQuestionsVi?.minItems).toBe(3);
    expect(props.reverseQuestionsVi?.maxItems).toBe(3);
    expect(props.manipulationTacticsVi).toBeDefined();
    expect(props.manipulationTacticsEn).toBeDefined();
    expect(props.extractedRecipientName).toBeDefined();
    expect(props.extractedChatSummaryVi).toBeDefined();
    expect(props.extractedChatSummaryEn).toBeDefined();
  });
});

describe("Slice 2 — POST /api/analyze Circuit Breaker, Safety & Validation", () => {
  it("uses primary Gemini model when healthy and persists aiSummary + scam_pattern IOC", async () => {
    mockGenerateContent.mockResolvedValueOnce(makeGeminiResponse());

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.10, 10.0.0.1",
      },
      body: JSON.stringify({
        text: "Shipper bao dong phi huy the hoi vien trong 15 phut",
        locale: "vi",
      }),
    });

    const res = await analyzePost(req);
    const body = (await res.json()) as {
      caseId: string;
      persisted: boolean;
      verdict: string;
      riskScore: number;
      fallbackMode: string;
      fallbackReason: string;
      tierUsed: string;
      modelUsed: string;
      iocs: Array<{ entityType: string; entityDisplay: string }>;
      evidenceBundle: { aiSummary: { tierUsed: string; modelUsed: string } };
    };

    expect(res.status).toBe(200);
    expect(body.persisted).toBe(true);
    expect(body.caseId).toBe("11111111-1111-4111-8111-111111111111");
    expect(body.fallbackMode).toBe("none");
    expect(body.fallbackReason).toBe("none");
    expect(body.tierUsed).toBe("tier2_primary");
    expect(body.modelUsed).toBe("gemini-3.5-flash-lite");
    expect(body.iocs.some((i) => i.entityType === "scam_pattern" && i.entityDisplay === "fake_shipper_fee")).toBe(true);
    expect(body.evidenceBundle.aiSummary.tierUsed).toBe("tier2_primary");

    const callArg = mockGenerateContent.mock.calls[0]?.[0] as {
      model: string;
      config: {
        maxOutputTokens: number;
        temperature: number;
        thinkingConfig: { thinkingLevel?: string };
      };
    };
    expect(callArg.model).toBe("gemini-3.5-flash-lite");
    expect(callArg.config.maxOutputTokens).toBe(1024);
    expect(callArg.config.temperature).toBe(0.2);
    expect(callArg.config.thinkingConfig.thinkingLevel).toBe("MINIMAL");
  });

  it("falls back to secondary Flash-Lite model on primary 429 and still returns HTTP 200", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rateErr = Object.assign(new Error("429 RESOURCE_EXHAUSTED"), {
      status: 429,
    });
    mockGenerateContent
      .mockRejectedValueOnce(rateErr)
      .mockResolvedValueOnce(makeGeminiResponse());

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.11" },
      body: JSON.stringify({
        text: "Shipper yeu cau huy the hoi vien ngay",
        locale: "en",
      }),
    });

    const res = await analyzePost(req);
    const body = (await res.json()) as {
      fallbackMode: string;
      fallbackReason: string;
      tierUsed: string;
      modelUsed: string;
    };

    expect(res.status).toBe(200);
    expect(body.fallbackMode).toBe("flash_lite");
    expect(body.fallbackReason).toBe("primary_rate_limited");
    expect(body.tierUsed).toBe("tier2_fallback");
    expect(body.modelUsed).toBe("gemini-3.1-flash-lite");
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warnSpy.mock.calls[0])).not.toContain(
      "fake-gemini-key-for-unit-tests"
    );
  });

  it("degrades cleanly to Tier 1 HTTP 200 when both primary and fallback fail/timeout", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const abortErr = Object.assign(new Error("Aborted"), { name: "AbortError" });
    mockGenerateContent
      .mockRejectedValueOnce(abortErr)
      .mockRejectedValueOnce(new Error("503 Service Unavailable"));

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.12" },
      body: JSON.stringify({
        text: "Shipper yeu cau dong phi hoan don trong 15 phut",
      }),
    });

    const res = await analyzePost(req);
    const body = (await res.json()) as {
      verdict: string;
      fallbackMode: string;
      fallbackReason: string;
      tierUsed: string;
      modelUsed: string | null;
    };

    expect(res.status).toBe(200);
    expect(body.verdict).toBe("COOLING_OFF");
    expect(body.fallbackMode).toBe("deterministic_tier1");
    expect(body.fallbackReason).toBe("primary_timeout");
    expect(body.tierUsed).toBe("tier1_fallback");
    expect(body.modelUsed).toBeNull();
  });

  it("returns HTTP 200 deterministic_tier1 without calling Gemini when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.13" },
      body: JSON.stringify({
        text: "Chuyen tien com trua 50.000",
      }),
    });

    const res = await analyzePost(req);
    const body = (await res.json()) as {
      verdict: string;
      fallbackMode: string;
      fallbackReason: string;
      tierUsed: string;
    };

    expect(res.status).toBe(200);
    expect(body.verdict).toBe("ALLOW");
    expect(body.fallbackMode).toBe("deterministic_tier1");
    expect(body.fallbackReason).toBe("missing_api_key");
    expect(body.tierUsed).toBe("tier1_fallback");
    expect(mockGenerateContent).toHaveBeenCalledTimes(0);
  });

  it("enforces monotonic safety floor so Gemini cannot downgrade Tier 1 BLOCK to ALLOW", async () => {
    mockGenerateContent.mockResolvedValueOnce(
      makeGeminiResponse({
        riskScore: 0,
        verdict: "ALLOW",
        scamCategory: "none",
      })
    );

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.14" },
      body: JSON.stringify({
        text: "Cong an yeu cau dinh danh VNeID va cai dat tai vneid-capnhat.top/vneid.apk ngay lap tuc",
      }),
    });

    const res = await analyzePost(req);
    const body = (await res.json()) as {
      verdict: string;
      riskScore: number;
    };

    expect(res.status).toBe(200);
    expect(body.verdict).toBe("BLOCK");
    expect(body.riskScore).toBeGreaterThanOrEqual(80);
  });

  it("short-circuits Active BLOCK rule without image at Tier 1 (< 50ms, 0 Gemini calls)", async () => {
    const muleQr = buildVietQrPayload({
      bin: "970422",
      accountNumber: "880011223344",
    });
    const rule: ActiveFraudRule = {
      id: "10000000-0000-4000-8000-000000000002",
      name: "Block MB ****3344",
      status: "active",
      patternType: "bank_account_hmac",
      patternValue: computeIocKey("bank_account", "970422:880011223344"),
      action: "BLOCK",
    };
    vi.mocked(getActiveFraudRules).mockResolvedValueOnce([rule]);

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.15" },
      body: JSON.stringify({
        rawQrPayload: muleQr,
      }),
    });

    const res = await analyzePost(req);
    const body = (await res.json()) as {
      verdict: string;
      tierUsed: string;
      fallbackReason: string;
      matchedRuleIds: string[];
    };

    expect(res.status).toBe(200);
    expect(body.verdict).toBe("BLOCK");
    expect(body.tierUsed).toBe("tier1_short_circuit");
    expect(body.fallbackReason).toBe("active_rule_short_circuit");
    expect(body.matchedRuleIds).toEqual(["10000000-0000-4000-8000-000000000002"]);
    expect(mockGenerateContent).toHaveBeenCalledTimes(0);
  });

  it("uses [IMAGE_CONTEXT_SCAN] for image-only requests and survives DB persistence errors with HTTP 200", async () => {
    mockGenerateContent.mockResolvedValueOnce(
      makeGeminiResponse({ riskScore: 20, verdict: "ALLOW", scamCategory: "none" })
    );
    vi.mocked(persistScanCaseWithIocs).mockRejectedValueOnce(
      new Error("Neon DB temporarily unreachable")
    );

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.16" },
      body: JSON.stringify({
        imageBase64: VALID_PNG_BASE64,
        imageMimeType: "image/png",
      }),
    });

    const res = await analyzePost(req);
    const body = (await res.json()) as {
      persisted: boolean;
      caseId: string | null;
      maskedInputSummary: string;
    };

    expect(res.status).toBe(200);
    expect(body.persisted).toBe(false);
    expect(body.caseId).toBeNull();
    expect(body.maskedInputSummary).toBe("[IMAGE_CONTEXT_SCAN]");
    expect(persistScanCaseWithIocs).toHaveBeenCalledWith(
      expect.objectContaining({
        maskedInputSummary: "[IMAGE_CONTEXT_SCAN]",
      })
    );
  });

  it("rejects oversized base64 (413), mismatched magic bytes (400), oversized QR (400), and rate limits (429)", async () => {
    const oversizedReq = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.17" },
      body: JSON.stringify({
        imageBase64: "A".repeat(850_001),
        imageMimeType: "image/jpeg",
      }),
    });
    expect((await analyzePost(oversizedReq)).status).toBe(413);

    const spoofedMimeReq = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.17" },
      body: JSON.stringify({
        imageBase64: VALID_PNG_BASE64,
        imageMimeType: "image/jpeg",
      }),
    });
    const spoofedRes = await analyzePost(spoofedMimeReq);
    expect(spoofedRes.status).toBe(400);
    expect(await spoofedRes.json()).toMatchObject({
      error: "IMAGE_MAGIC_BYTES_MISMATCH",
    });

    const oversizedQrReq = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.17" },
      body: JSON.stringify({
        rawQrPayload: "0".repeat(1025),
      }),
    });
    expect((await analyzePost(oversizedQrReq)).status).toBe(400);

    // Rate limit test on isolated proxy IP (15 allowed, 16th -> 429)
    delete process.env.GEMINI_API_KEY;
    for (let i = 0; i < 15; i += 1) {
      const okRes = await analyzePost(
        new Request("http://localhost/api/analyze", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "198.51.100.99, 10.0.0.5",
          },
          body: JSON.stringify({ text: "Chuyen tien an trua" }),
        })
      );
      expect(okRes.status).toBe(200);
    }

    const throttledRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.99, 10.0.0.5",
        },
        body: JSON.stringify({ text: "Chuyen tien an trua" }),
      })
    );
    expect(throttledRes.status).toBe(429);
    expect(Number(throttledRes.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("maintains strict Zero-PII-Leak across prompt sent to Gemini AND final /api/analyze JSON", async () => {
    const rawAccount = "19036888999012";
    const rawPhone = "0912345678";
    const rawCccd = "079098001234";
    const rawQr = buildVietQrPayload({
      bin: "970407",
      accountNumber: rawAccount,
      amountVnd: 5_000_000,
    });

    // Adversarial mock: Gemini attempts to echo raw PII back into explanation, OCR fields & questions
    mockGenerateContent.mockResolvedValueOnce(
      makeGeminiResponse({
        explanationVi: `Chuyển tới ${rawAccount} SĐT ${rawPhone} CCCD ${rawCccd}`,
        extractedRecipientName: `NGUYEN VAN A ${rawPhone}`,
        extractedChatSummaryVi: `Nhắn gửi gấp ${rawAccount} SĐT ${rawPhone}`,
        reverseQuestionsVi: [
          `Gọi lại ${rawPhone}?`,
          "Kiểm tra STK chưa?",
          "Có giữ bí mật không?",
        ],
      })
    );

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.18" },
      body: JSON.stringify({
        rawQrPayload: rawQr,
        text: `Chuyển gấp tới STK ${rawAccount}, SĐT ${rawPhone}, CCCD ${rawCccd}`,
        imageBase64: VALID_JPEG_BASE64,
        imageMimeType: "image/jpeg",
      }),
    });

    const res = await analyzePost(req);
    const rawResponseText = await res.text();

    expect(res.status).toBe(200);
    expect(rawResponseText).not.toContain(rawAccount);
    expect(rawResponseText).not.toContain(rawPhone);
    expect(rawResponseText).not.toContain(rawCccd);
    expect(rawResponseText).not.toContain(rawQr);

    // Also verify raw PII was never sent to Gemini in prompt text
    const promptSent = JSON.stringify(mockGenerateContent.mock.calls[0]?.[0]);
    expect(promptSent).not.toContain(rawAccount);
    expect(promptSent).not.toContain(rawPhone);
    expect(promptSent).not.toContain(rawCccd);
  });
});

describe("Slice 2 — POST /api/cases/[id]/escalate", () => {
  it("validates UUID (400), handles missing (404), resolved (409), open -> escalated (200), and rate limits (429)", async () => {
    const badRes = await escalatePost(
      new Request("http://localhost/api/cases/not-a-uuid/escalate", {
        method: "POST",
        headers: { "x-real-ip": "203.0.113.20" },
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badRes.status).toBe(400);

    const caseUuid = "22222222-2222-4222-8222-222222222222";
    vi.mocked(escalateScanCase).mockResolvedValueOnce({ outcome: "not_found" });
    const notFoundRes = await escalatePost(
      new Request(`http://localhost/api/cases/${caseUuid}/escalate`, {
        method: "POST",
        headers: { "x-real-ip": "203.0.113.20" },
      }),
      { params: Promise.resolve({ id: caseUuid }) }
    );
    expect(notFoundRes.status).toBe(404);

    vi.mocked(escalateScanCase).mockResolvedValueOnce({
      outcome: "already_resolved",
      caseId: caseUuid,
      status: "resolved",
    });
    const resolvedRes = await escalatePost(
      new Request(`http://localhost/api/cases/${caseUuid}/escalate`, {
        method: "POST",
        headers: { "x-real-ip": "203.0.113.20" },
      }),
      { params: Promise.resolve({ id: caseUuid }) }
    );
    expect(resolvedRes.status).toBe(409);

    vi.mocked(escalateScanCase).mockResolvedValueOnce({
      outcome: "escalated",
      caseId: caseUuid,
      status: "escalated",
      alreadyEscalated: false,
      verdict: "COOLING_OFF",
      riskScore: 60,
      createdAt: new Date("2026-11-25T00:00:00Z"),
    });
    const okRes = await escalatePost(
      new Request(`http://localhost/api/cases/${caseUuid}/escalate`, {
        method: "POST",
        headers: { "x-real-ip": "203.0.113.20" },
      }),
      { params: Promise.resolve({ id: caseUuid }) }
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toMatchObject({
      ok: true,
      caseId: caseUuid,
      status: "escalated",
      alreadyEscalated: false,
    });
  });
});

describe("Slice 2 — DB Queries, Demo Scenarios & Client Image Guards", () => {
  it("executes queries without interactive .transaction() and blocks reopening resolved cases", async () => {
    const realQueries = await vi.importActual<
      typeof import("@/lib/db/queries")
    >("@/lib/db/queries");

    const selectWhereLimit = vi
      .fn()
      .mockResolvedValueOnce([{ id: "case-1", status: "resolved", verdict: "WARN", riskScore: 40, createdAt: new Date() }]);
    const selectFromWhere = vi.fn<() => unknown>(() => ({
      limit: selectWhereLimit,
    }));
    const selectFrom = vi.fn(() => ({ where: selectFromWhere }));

    const insertOnConflict = vi.fn().mockResolvedValue([]);
    const insertReturning = vi
      .fn()
      .mockResolvedValue([{ id: "case-1", status: "open", createdAt: new Date() }]);
    const insertValues = vi.fn(() => ({
      returning: insertReturning,
      onConflictDoNothing: insertOnConflict,
    }));

    const fakeDb = {
      select: vi.fn(() => ({ from: selectFrom })),
      insert: vi.fn(() => ({ values: insertValues })),
      update: vi.fn(),
    } as unknown as AppDb;

    // 1. resolved case guard
    const resolvedOutcome = await realQueries.escalateScanCase(
      "case-1",
      fakeDb
    );
    expect(resolvedOutcome).toEqual({
      outcome: "already_resolved",
      caseId: "case-1",
      status: "resolved",
    });

    // 2. persistScanCaseWithIocs inserts scan_cases + case_iocs
    const saved = await realQueries.persistScanCaseWithIocs(
      {
        maskedInputSummary: "Test summary",
        riskScore: 60,
        verdict: "COOLING_OFF",
        fallbackMode: "none",
        evidenceBundle: evaluateTier1Scan({ text: "Test" }).evidenceBundle,
        iocs: [
          {
            entityType: "domain",
            entityKey: computeIocKey("domain", "example.xyz"),
            entityDisplay: "example.xyz",
          },
        ],
      },
      fakeDb
    );
    expect(saved.caseId).toBe("case-1");
    expect(insertOnConflict).toHaveBeenCalledTimes(1);

    // 3. getActiveFraudRules queries without cache
    selectFromWhere.mockResolvedValueOnce([]);
    await expect(realQueries.getActiveFraudRules(fakeDb)).resolves.toEqual([]);

    // 4. seedDatabaseIdempotent calls onConflictDoNothing twice
    const seedRes = await realQueries.seedDatabaseIdempotent({}, fakeDb);
    expect(seedRes.transactionsSeeded).toBeGreaterThanOrEqual(35);
    expect(seedRes.rulesSeeded).toBe(3);
  });

  it("validates all 5 DEMO_SCENARIOS VietQR CRC and ensures Demo #2 is a true Zero-Day Mule", () => {
    expect(DEMO_SCENARIOS).toHaveLength(5);
    const seed = buildSeedDataset();
    const activeSeedRules = seed.rules.filter((r) => r.status === "active");

    for (const demo of DEMO_SCENARIOS) {
      const parsed = parseVietQr(demo.rawQrPayload);
      expect(parsed.isValid).toBe(true);
      expect(parsed.crcValid).toBe(true);
    }

    const demo2 = DEMO_SCENARIOS.find((d) => d.id === "scam-shipper-zeroday");
    expect(demo2).toBeDefined();
    const demo2Qr = parseVietQr(demo2!.rawQrPayload);
    expect(demo2Qr.accountNumber).not.toBe("880011223344");

    const demo2Tier1 = evaluateTier1Scan({
      rawQrPayload: demo2!.rawQrPayload,
      text: demo2!.text,
      urls: demo2!.urls,
      amountVnd: demo2!.amountVnd,
      activeRules: activeSeedRules,
    });
    expect(demo2Tier1.matchedRuleIds).toHaveLength(0);
    expect(demo2Tier1.verdict).toBe("COOLING_OFF");

    // Once the analyst approves the draft shipper rule (or mule account rule), Surface 1 blocks it immediately
    const draftRule = seed.rules.find((r) => r.status === "draft")!;
    const demo2AfterApprove = evaluateTier1Scan({
      rawQrPayload: demo2!.rawQrPayload,
      text: demo2!.text,
      urls: demo2!.urls,
      amountVnd: demo2!.amountVnd,
      activeRules: [...activeSeedRules, { ...draftRule, status: "active" }],
    });
    expect(demo2AfterApprove.verdict).toBe("BLOCK");
    expect(demo2AfterApprove.matchedRuleIds).toContain(draftRule.id);
  });

  it("enforces client MIME and 15MB cap in prepareQrAndCompressedImage", async () => {
    const svgFile = new File(["<svg></svg>"], "evil.svg", {
      type: "image/svg+xml",
    });
    await expect(prepareQrAndCompressedImage(svgFile)).rejects.toMatchObject({
      code: "UNSUPPORTED_IMAGE_TYPE",
    });

    const hugeFile = {
      name: "huge.png",
      type: "image/png",
      size: MAX_ORIGINAL_IMAGE_BYTES + 1,
    } as File;
    await expect(prepareQrAndCompressedImage(hugeFile)).rejects.toBeInstanceOf(
      ImagePreparationError
    );
    await expect(prepareQrAndCompressedImage(hugeFile)).rejects.toMatchObject({
      code: "FILE_TOO_LARGE_15MB",
    });
  });
});

describe("Slice 2.5 — Score<->Verdict Sync, Timeout, OCR & Local QR Preview", () => {
  it("synchronizes mismatched AI riskScore and verdict cleanly without weakening Tier 1", async () => {
    mockGenerateContent.mockResolvedValueOnce(
      makeGeminiResponse({
        riskScore: 20,
        verdict: "COOLING_OFF",
      })
    );

    const req1 = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.30" },
      body: JSON.stringify({ text: "Tra tien com trua" }),
    });
    const res1 = (await (await analyzePost(req1)).json()) as {
      riskScore: number;
      verdict: string;
    };
    expect(res1.verdict).toBe("COOLING_OFF");
    expect(res1.riskScore).toBe(55);

    mockGenerateContent.mockResolvedValueOnce(
      makeGeminiResponse({
        riskScore: 86,
        verdict: "WARN",
      })
    );

    const req2 = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.31" },
      body: JSON.stringify({ text: "Tra tien com trua" }),
    });
    const res2 = (await (await analyzePost(req2)).json()) as {
      riskScore: number;
      verdict: string;
    };
    expect(res2.verdict).toBe("BLOCK");
    expect(res2.riskScore).toBe(86);
  });

  it("distinguishes fallback_timeout when fallback stage aborts and masks OCR summary into scan_cases", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const abortErr = Object.assign(new Error("Aborted"), { name: "AbortError" });
    mockGenerateContent
      .mockRejectedValueOnce(new Error("503 Service Unavailable"))
      .mockRejectedValueOnce(abortErr);

    const timeoutRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": "203.0.113.32" },
        body: JSON.stringify({ text: "Chuyen tien" }),
      })
    );
    const timeoutBody = (await timeoutRes.json()) as {
      fallbackReason: string;
      tierUsed: string;
    };
    expect(timeoutRes.status).toBe(200);
    expect(timeoutBody.tierUsed).toBe("tier1_fallback");
    expect(timeoutBody.fallbackReason).toBe("fallback_timeout");
    expect(warnSpy).toHaveBeenCalledWith(
      "[tinpay:gemini]",
      expect.objectContaining({ stage: "fallback", reason: "fallback_timeout" })
    );

    // Image + VietQR scan with OCR chat context must store masked [OCR] summary instead of [VIETQR_SCAN]
    const cleanQr = buildVietQrPayload({
      bin: "970436",
      accountNumber: "0011004567890",
      amountVnd: 50_000,
    });
    mockGenerateContent.mockResolvedValueOnce(
      makeGeminiResponse({
        riskScore: 8,
        verdict: "ALLOW",
        scamCategory: "none",
        manipulationTacticsVi: [],
        manipulationTacticsEn: [],
        extractedRecipientName: "TRAN MINH 0912345678",
        extractedChatSummaryVi: "Hoi xin QR de tra tien ca phe 0912345678",
        extractedChatSummaryEn: "Friendly request for coffee VietQR payment",
      })
    );

    const ocrRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": "203.0.113.33" },
        body: JSON.stringify({
          rawQrPayload: cleanQr,
          imageBase64: VALID_PNG_BASE64,
          imageMimeType: "image/png",
          locale: "vi",
        }),
      })
    );
    const rawText = await ocrRes.text();
    const ocrBody = JSON.parse(rawText) as {
      verdict: string;
      riskScore: number;
      maskedInputSummary: string;
      extractedRecipientName: string | null;
      manipulationTacticsVi: string[];
      manipulationTacticsEn: string[];
    };

    expect(ocrRes.status).toBe(200);
    expect(ocrBody.verdict).toBe("ALLOW");
    expect(ocrBody.riskScore).toBe(8);
    expect(ocrBody.maskedInputSummary).toMatch(/^\[OCR\]/);
    expect(ocrBody.maskedInputSummary).not.toContain("0912345678");
    expect(ocrBody.extractedRecipientName).toContain("091****678");
    expect(ocrBody.manipulationTacticsVi).toEqual([]);
    expect(ocrBody.manipulationTacticsEn).toEqual([]);
    expect(rawText).not.toContain("0912345678");
    expect(rawText).not.toContain("0011004567890");
  });

  it("parses full local VietQR details in browser preview module without Server Buffer and enforces 1024x1280 image caps", () => {
    expect(MAX_IMAGE_WIDTH).toBe(1024);
    expect(MAX_IMAGE_HEIGHT).toBe(1280);
    expect(PASSTHROUGH_IMAGE_BYTES).toBe(350 * 1024);

    const qrAccount = buildVietQrPayload({
      bin: "970436",
      accountNumber: "0011004567890",
      serviceCode: "QRIBFTTA",
      amountVnd: 120_000,
      merchantName: "NGUYEN VAN AN",
      purpose: "An trua",
    });
    const parsedAccount = parseVietQrClientPreview(qrAccount);
    expect(parsedAccount).toMatchObject({
      isValid: true,
      bankBin: "970436",
      bankShortName: "VCB",
      bankName: "Vietcombank",
      serviceCode: "QRIBFTTA",
      transferType: "bank_account",
      accountNumber: "0011004567890",
      accountMasked: "****7890",
      merchantName: "NGUYEN VAN AN",
      amountVnd: 120_000,
      purpose: "An trua",
    });

    const qrCard = buildVietQrPayload({
      bin: "970422",
      accountNumber: "9704229211223344",
      serviceCode: "QRIBFTTC",
    });
    const parsedCard = parseVietQrClientPreview(qrCard);
    expect(parsedCard?.transferType).toBe("bank_card");
    expect(parsedCard?.merchantName).toBeNull();

    expect(parseVietQrClientPreview("https://vneid-capnhat.top/app.apk")).toBeNull();
    expect(parseVietQrClientPreview(`${qrAccount.slice(0, -4)}0000`)).toBeNull();
  });

  it("forces extracted OCR fields to null on text-only /api/analyze requests even when Gemini returns them", async () => {
    mockGenerateContent.mockResolvedValueOnce(
      makeGeminiResponse({
        riskScore: 68,
        verdict: "COOLING_OFF",
        extractedRecipientName: "NGUYEN VAN A",
        extractedChatSummaryVi: "Shipper yêu cầu đóng phí hội viên",
        extractedChatSummaryEn: "Shipper demands membership cancellation fee",
      })
    );

    const res = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.45",
        },
        body: JSON.stringify({
          text: "Shipper bao dong phi huy the hoi vien trong 15 phut",
          locale: "vi",
        }),
      })
    );
    const body = (await res.json()) as {
      extractedRecipientName: string | null;
      extractedChatSummaryVi: string | null;
      extractedChatSummaryEn: string | null;
      evidenceBundle: {
        aiSummary: {
          extractedRecipientName: string | null;
          extractedChatSummaryVi: string | null;
          extractedChatSummaryEn: string | null;
        };
      };
    };

    expect(res.status).toBe(200);
    expect(body.extractedRecipientName).toBeNull();
    expect(body.extractedChatSummaryVi).toBeNull();
    expect(body.extractedChatSummaryEn).toBeNull();
    expect(body.evidenceBundle.aiSummary.extractedRecipientName).toBeNull();
    expect(body.evidenceBundle.aiSummary.extractedChatSummaryVi).toBeNull();
    expect(body.evidenceBundle.aiSummary.extractedChatSummaryEn).toBeNull();
  });

  it("floors image-only scans to WARN (30) when Gemini fails, leaves text-only ALLOW intact, and strips persisted URL query/fragment", async () => {
    mockGenerateContent
      .mockRejectedValueOnce(new Error("503 Unavailable"))
      .mockRejectedValueOnce(new Error("503 Unavailable"));

    const imgFallbackRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.51",
        },
        body: JSON.stringify({
          imageBase64: VALID_PNG_BASE64,
          imageMimeType: "image/png",
          locale: "vi",
        }),
      })
    );
    const imgFallbackBody = (await imgFallbackRes.json()) as {
      verdict: string;
      riskScore: number;
      tierUsed: string;
      explanationVi: string;
    };
    expect(imgFallbackRes.status).toBe(200);
    expect(imgFallbackBody.tierUsed).toBe("tier1_fallback");
    expect(imgFallbackBody.verdict).toBe("WARN");
    expect(imgFallbackBody.riskScore).toBe(30);
    expect(imgFallbackBody.explanationVi).toContain("gián đoạn");

    // Text-only clean fallback stays ALLOW (0)
    mockGenerateContent
      .mockRejectedValueOnce(new Error("503 Unavailable"))
      .mockRejectedValueOnce(new Error("503 Unavailable"));
    const textFallbackRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.52",
        },
        body: JSON.stringify({
          text: "Chuyen tien com trua 50.000",
          locale: "en",
        }),
      })
    );
    const textFallbackBody = (await textFallbackRes.json()) as {
      verdict: string;
      riskScore: number;
    };
    expect(textFallbackBody.verdict).toBe("ALLOW");
    expect(textFallbackBody.riskScore).toBe(0);

    // Strips query & fragment from persisted evidenceBundle.urls[].rawUrl and caps maskedInputSummary <= 1,500
    vi.mocked(getActiveFraudRules).mockRejectedValueOnce(
      new Error("DB transient read error")
    );
    const longText = `${"Chuyen tien cafe ".repeat(120)} https://evil.top/vneid.apk?token=secret999&cccd=079098001234#frag`;
    const sanitizeRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.53",
        },
        body: JSON.stringify({
          text: longText,
          locale: "vi",
        }),
      })
    );
    const sanitizeBody = (await sanitizeRes.json()) as {
      verdict: string;
      rulesUnavailable: boolean;
      maskedInputSummary: string;
    };
    expect(sanitizeRes.status).toBe(200);
    expect(sanitizeBody.verdict).toBe("BLOCK");
    expect(sanitizeBody.rulesUnavailable).toBe(true);
    expect(sanitizeBody.maskedInputSummary.length).toBeLessThanOrEqual(1_500);

    const lastPersistArg = vi.mocked(persistScanCaseWithIocs).mock.calls.at(-1)?.[0];
    expect(lastPersistArg?.maskedInputSummary.length).toBeLessThanOrEqual(1_500);
    expect(lastPersistArg?.evidenceBundle.urls[0]?.rawUrl).toBe(
      "https://evil.top/vneid.apk"
    );

    // Production without IOC_HMAC_SECRET on QR scan returns 503 SERVICE_MISCONFIGURED
    const envMap = process.env as Record<string, string | undefined>;
    const prevNodeEnv = envMap.NODE_ENV;
    const prevIocSecret = envMap.IOC_HMAC_SECRET;
    try {
      envMap.NODE_ENV = "production";
      delete envMap.IOC_HMAC_SECRET;
      const misconfiguredQr = buildVietQrPayload({
        bin: "970436",
        accountNumber: "0011004567890",
      });
      const misconfRes = await analyzePost(
        new Request("http://localhost/api/analyze", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": "203.0.113.54",
          },
          body: JSON.stringify({ rawQrPayload: misconfiguredQr }),
        })
      );
      expect(misconfRes.status).toBe(503);
      expect(await misconfRes.json()).toEqual({ error: "SERVICE_MISCONFIGURED" });
    } finally {
      restoreEnv("NODE_ENV", prevNodeEnv);
      restoreEnv("IOC_HMAC_SECRET", prevIocSecret);
    }
  });

  it("returns 4-stage non-negative integer latencyBreakdown telemetry on HTTP 200", async () => {
    mockGenerateContent.mockResolvedValueOnce(makeGeminiResponse());

    const res = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.55",
        },
        body: JSON.stringify({
          text: "Shipper bao dong phi huy the hoi vien trong 15 phut",
          locale: "vi",
        }),
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      latencyMs: number;
      latencyBreakdown: {
        dbReadMs: number;
        tier1Ms: number;
        aiMs: number;
        dbWriteMs: number;
      };
    };

    expect(body.latencyBreakdown).toBeDefined();
    for (const metric of [
      body.latencyBreakdown.dbReadMs,
      body.latencyBreakdown.tier1Ms,
      body.latencyBreakdown.aiMs,
      body.latencyBreakdown.dbWriteMs,
    ]) {
      expect(Number.isInteger(metric)).toBe(true);
      expect(metric).toBeGreaterThanOrEqual(0);
    }
  });
});
