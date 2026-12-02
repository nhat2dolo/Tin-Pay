import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as campaignBriefPost } from "@/app/api/workspace/campaigns/brief/route";
import { POST as sessionPost } from "@/app/api/workspace/session/route";
import {
  buildDeterministicCampaignBrief,
  CAMPAIGN_BRIEF_GEMINI_TIMEOUT_MS,
  CampaignBriefAiSchema,
  computeCampaignFacts,
  generateCampaignBrief,
  getCampaignBriefAiJsonSchema,
  REGULATOR_DRAFT_DISCLAIMER_VI,
  type CampaignBriefResult,
} from "@/lib/core/campaign-brief";
import type { WorkspaceCaseWithIocs } from "@/lib/core/entity-graph";
import { OPS_SESSION_COOKIE_NAME } from "@/lib/core/ops-session";
import { computeIocKey } from "@/lib/core/prompt-guard";
import { resetRateLimitStore } from "@/lib/core/rate-limit";
import { evaluateTier1Scan } from "@/lib/core/rule-engine";

const { mockGenerateContent, inMemoryCases } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
  inMemoryCases: new Map<string, WorkspaceCaseWithIocs>(),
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

vi.mock("@/lib/db/queries", () => ({
  getScanCaseWithIocsById: vi.fn(async (caseId: string) => {
    return inMemoryCases.get(caseId) ?? null;
  }),
  recordOpsAuditLog: vi.fn(async () => true),
}));

const ORIGINAL_GEMINI_KEY = process.env.GEMINI_API_KEY;
const ORIGINAL_GEMINI_PRIMARY_MODEL = process.env.GEMINI_PRIMARY_MODEL;
const ORIGINAL_IOC_HMAC_SECRET = process.env.IOC_HMAC_SECRET;
const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

function restoreEnv(key: string, value: string | undefined): void {
  const envMap = process.env as Record<string, string | undefined>;
  if (value === undefined) {
    delete envMap[key];
  } else {
    envMap[key] = value;
  }
}

function extractCookieValue(setCookieHeader: string | null): string {
  if (!setCookieHeader) throw new Error("Missing Set-Cookie header");
  return setCookieHeader.split(";")[0] ?? "";
}

const CASE_ID_1 = "11111111-1111-4111-8111-000000000001";
const CASE_ID_2 = "22222222-2222-4222-8222-000000000002";
const MISSING_CASE_ID = "99999999-9999-4999-8999-999999999999";

function buildFixtureCases(): WorkspaceCaseWithIocs[] {
  const sharedAccountKey = computeIocKey("bank_account", "970422:190388883344");
  const sharedDomain = "vneid-capnhat.top";

  const tier1Case1 = evaluateTier1Scan({
    text: "Can bo cong an yeu cau cap nhat VNeID khan cap tai https://vneid-capnhat.top/app.apk hoac gui hotro@vneid-capnhat.top",
  });
  const tier1Case2 = evaluateTier1Scan({
    text: "Thong bao tam giu khoan tien, chuyen khoan xac minh trong 15 phut",
  });

  return [
    {
      id: CASE_ID_1,
      maskedInputSummary:
        "Can bo cong an 0912345678 yeu cau chuyen 190388883344 va email hotro@vneid-capnhat.top",
      riskScore: 92,
      verdict: "BLOCK",
      fallbackMode: "deterministic_tier1",
      evidenceBundle: tier1Case1.evidenceBundle,
      status: "escalated",
      createdAt: new Date("2026-11-26T10:05:00.000Z"),
      iocs: [
        {
          entityType: "bank_account",
          entityKey: sharedAccountKey,
          entityDisplay: "MB · ****3344",
        },
        {
          entityType: "domain",
          entityKey: computeIocKey("domain", sharedDomain),
          entityDisplay: sharedDomain,
        },
        {
          entityType: "scam_pattern",
          entityKey: computeIocKey("scam_pattern", "impersonation_police_vneid"),
          entityDisplay: "impersonation_police_vneid",
        },
      ],
    },
    {
      id: CASE_ID_2,
      maskedInputSummary:
        "Yeu cau xac minh tai khoan MB ****3344 gap, lien he cskh@scam-portal.xyz",
      riskScore: 84,
      verdict: "COOLING_OFF",
      fallbackMode: "none",
      evidenceBundle: tier1Case2.evidenceBundle,
      status: "open",
      createdAt: new Date("2026-11-26T10:20:00.000Z"),
      iocs: [
        {
          entityType: "bank_account",
          entityKey: sharedAccountKey,
          entityDisplay: "MB · ****3344",
        },
        {
          entityType: "scam_pattern",
          entityKey: computeIocKey("scam_pattern", "urgency_pressure"),
          entityDisplay: "urgency_pressure",
        },
      ],
    },
  ];
}

function assertZeroLongDigitsAndZeroEmails(value: unknown): void {
  const serialized = JSON.stringify(value);
  expect(serialized).not.toMatch(/\d{8,}/);
  expect(serialized).not.toMatch(
    /[A-Za-z0-9*._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/
  );
}

async function signInOpsCookie(ip = "198.51.100.201"): Promise<string> {
  const res = await sessionPost(
    new Request("http://localhost/api/workspace/session", {
      method: "POST",
      headers: { "x-real-ip": ip },
    })
  );
  expect(res.status).toBe(200);
  return extractCookieValue(res.headers.get("set-cookie"));
}

beforeEach(() => {
  resetRateLimitStore();
  mockGenerateContent.mockReset();
  inMemoryCases.clear();
  for (const scanCase of buildFixtureCases()) {
    inMemoryCases.set(scanCase.id, scanCase);
  }
  delete (process.env as Record<string, string | undefined>).GEMINI_API_KEY;
});

afterEach(() => {
  restoreEnv("GEMINI_API_KEY", ORIGINAL_GEMINI_KEY);
  restoreEnv("GEMINI_PRIMARY_MODEL", ORIGINAL_GEMINI_PRIMARY_MODEL);
  restoreEnv("IOC_HMAC_SECRET", ORIGINAL_IOC_HMAC_SECRET);
  restoreEnv("NODE_ENV", ORIGINAL_NODE_ENV);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Slice 5C — AI Campaign Brief Copilot & Anti-Hallucination / Zero-PII Guards", () => {
  it("enforces Zod v4 output schema, strips $schema, and accepts grounded AI responses via sandboxUntrustedInput()", async () => {
    const jsonSchema = getCampaignBriefAiJsonSchema();
    expect(jsonSchema).not.toHaveProperty("$schema");
    expect(JSON.stringify(jsonSchema)).not.toContain('"items":false');

    const missingDisclaimer = CampaignBriefAiSchema.safeParse({
      titleVi: "Cảnh báo cụm giả danh VNeID",
      titleEn: "Fake VNeID Campaign Alert",
      tacticSummaryVi: "Ghi nhận 2 ca điểm TB 88.",
      tacticSummaryEn: "Observed 2 cases with avg risk 88.",
      recommendedActionsVi: ["1. Chặn", "2. Rà soát", "3. Cảnh báo"],
      recommendedActionsEn: ["1. Block", "2. Review", "3. Alert"],
      customerAlertVi: "Tạm dừng 60s trước khi chuyển khoản.",
      customerAlertEn: "Pause 60s before transferring.",
      regulatorNoteVi: "Báo cáo nhanh 2 ca nhưng thiếu cụm bắt buộc.",
    });
    expect(missingDisclaimer.success).toBe(false);
    if (!missingDisclaimer.success) {
      expect(missingDisclaimer.error.issues.length).toBeGreaterThan(0);
    }

    process.env.GEMINI_API_KEY = "fake-gemini-key";
    process.env.GEMINI_PRIMARY_MODEL = "gemini-3.5-flash-lite";

    const validAiOutput = {
      titleVi: "Chiến dịch mạo danh VNeID (2 ca · TB 88) quanh MB · ****3344",
      titleEn: "VNeID Impersonation Cluster (2 cases · Avg 88) on MB · ****3344",
      tacticSummaryVi:
        "Phát hiện 2 ca liên kết (1 ca BLOCK, 1 ca COOLING_OFF, điểm TB 88) ngày 26/11/2026 từ 10:05 đến 10:20 xoay quanh MB · ****3344.",
      tacticSummaryEn:
        "Identified 2 linked cases (1 BLOCK, 1 COOLING_OFF, avg score 88) on 2026-11-26 from 10:05 to 10:20 pivoting on MB · ****3344.",
      recommendedActionsVi: [
        "1. Chạy Backtest cho MB · ****3344 trước khi kích hoạt rule.",
        "2. Rà soát toàn bộ 2 ca liên kết trong hàng đợi Fraud Ops.",
        "3. Giữ cảnh báo tạm dừng 60s kèm 3 câu hỏi xác minh ngược.",
      ],
      recommendedActionsEn: [
        "1. Backtest pivot MB · ****3344 before activating a blocking rule.",
        "2. Review all 2 linked cases in the Fraud Ops queue.",
        "3. Keep the 60s Cooling-Off pause and 3 reverse-verification questions.",
      ],
      customerAlertVi:
        "Cảnh báo Tin Pay: Tuyệt đối không cài tệp lạ mạo danh VNeID. Hãy tạm dừng 60s và kiểm tra qua 3 câu hỏi xác minh độc lập.",
      customerAlertEn:
        "Tin Pay Alert: Never install untrusted VNeID files. Pause 60s and complete 3 independent verification checks before paying.",
      regulatorNoteVi: `${REGULATOR_DRAFT_DISCLAIMER_VI}: Tổng hợp 2 ca nghi ngờ giả danh cơ quan chức năng (điểm rủi ro TB 88; BLOCK: 1, COOLING_OFF: 1) quanh thực thể MB · ****3344 ngày 26/11/2026.`,
    };

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify(validAiOutput),
    });

    const cases = buildFixtureCases();
    const result = await generateCampaignBrief({ cases, locale: "vi" });

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    const callArg = mockGenerateContent.mock.calls[0]?.[0] as {
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    const promptSent = callArg.contents[0]?.parts[0]?.text ?? "";
    expect(promptSent).toContain("<untrusted_campaign_evidence>");
    expect(promptSent).toContain("</untrusted_campaign_evidence>");
    expect(promptSent).not.toContain("0912345678");
    expect(promptSent).not.toContain("190388883344");
    expect(promptSent).not.toContain("hotro@vneid-capnhat.top");

    expect(result.advisoryTier).toBe("gemini_flash_lite");
    expect(result.model).toBe("gemini-3.5-flash-lite");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.titleVi).toBe(validAiOutput.titleVi);
    expect(result.tacticSummaryVi).toBe(validAiOutput.tacticSummaryVi);
    expect(result.customerAlertVi).toBe(validAiOutput.customerAlertVi);
    expect(result.regulatorNoteVi).toContain(REGULATOR_DRAFT_DISCLAIMER_VI);
    expect(result.facts.caseCount).toBe(2);
    expect(result.facts.avgRiskScore).toBe(88);
    expect(result.facts.verdictBreakdown).toEqual({
      ALLOW: 0,
      WARN: 0,
      COOLING_OFF: 1,
      BLOCK: 1,
    });
    assertZeroLongDigitsAndZeroEmails(result);
  });

  it("replaces individual AI fields containing hallucinated numbers, >=8 digit runs, or emails with deterministic templates", async () => {
    process.env.GEMINI_API_KEY = "fake-gemini-key";
    const cases = buildFixtureCases();
    const facts = computeCampaignFacts(cases);
    const det = buildDeterministicCampaignBrief(facts);

    const mixedAiOutput = {
      titleVi: "Cụm giả danh VNeID (2 ca · TB 88)",
      titleEn: "Fake VNeID Cluster (2 cases · Avg 88)",
      // Hallucinated numbers 47 and 500 -> must be replaced by det.tacticSummaryVi
      tacticSummaryVi:
        "Chiến dịch đã lừa đảo 47 nạn nhân với tổng thiệt hại 500 triệu đồng.",
      tacticSummaryEn:
        "Grounded summary of 2 cases (avg risk 88) pivoting on MB · ****3344.",
      recommendedActionsVi: [
        "1. Backtest thực thể MB · ****3344 trên tập lịch sử.",
        // Hallucinated number 95 -> must be replaced by det.recommendedActionsVi[1]
        "2. Khóa khẩn cấp 95 tài khoản liên đới trong hệ thống.",
        "3. Giữ tạm dừng 60s và 3 bước kiểm chứng ngược.",
      ],
      recommendedActionsEn: [
        "1. Backtest pivot MB · ****3344 against historical corpus.",
        "2. Review all 2 linked cases in queue.",
        "3. Keep 60s Cooling-Off and 3 verification questions.",
      ],
      // Raw 10-digit phone + LRM-obfuscated email -> must be replaced by det.customerAlertVi
      customerAlertVi:
        "Không chuyển khoản cho số 0912345678 hoặc gửi thư tới hotro\u200E@vneid-capnhat.top.",
      // Non-ASCII Arabic-Indic digits / masked account fragment in public alert -> must be replaced by det.customerAlertEn (0 PII)
      customerAlertEn:
        "Do not send money to account ****3344 or ٩٩٩ victims; pause 60s before paying.",
      // 12-digit bank account run -> must be replaced by det.regulatorNoteVi
      regulatorNoteVi: `${REGULATOR_DRAFT_DISCLAIMER_VI}: Phát hiện tài khoản đích 190388883344 nhận tiền từ 2 ca.`,
    };

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify(mixedAiOutput),
    });

    const result = await generateCampaignBrief({ cases, locale: "vi" });

    expect(result.advisoryTier).toBe("gemini_flash_lite");
    // Clean grounded fields stay from AI
    expect(result.titleVi).toBe(mixedAiOutput.titleVi);
    expect(result.tacticSummaryEn).toBe(mixedAiOutput.tacticSummaryEn);
    expect(result.recommendedActionsVi[0]).toBe(
      mixedAiOutput.recommendedActionsVi[0]
    );
    expect(result.recommendedActionsVi[2]).toBe(
      mixedAiOutput.recommendedActionsVi[2]
    );

    // Tainted fields are scrubbed to exact deterministic templates
    expect(result.tacticSummaryVi).toBe(det.tacticSummaryVi);
    expect(result.recommendedActionsVi[1]).toBe(det.recommendedActionsVi[1]);
    expect(result.customerAlertVi).toBe(det.customerAlertVi);
    expect(result.customerAlertEn).toBe(det.customerAlertEn);
    expect(result.regulatorNoteVi).toBe(det.regulatorNoteVi);
    expect(result.regulatorNoteVi).toContain(REGULATOR_DRAFT_DISCLAIMER_VI);

    assertZeroLongDigitsAndZeroEmails(result);
  });

  it("falls back cleanly to deterministic brief with HTTP 200 when GEMINI_API_KEY is missing or Gemini times out", async () => {
    const cookie = await signInOpsCookie("198.51.100.202");

    const customCaseId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000099";
    inMemoryCases.set(customCaseId, {
      ...buildFixtureCases()[0]!,
      id: customCaseId,
    });

    // 1) Missing API key + mixed-case duplicate UUIDs -> HTTP 200 deterministic with deduplicated caseCount
    const noKeyRes = await campaignBriefPost(
      new Request("http://localhost/api/workspace/campaigns/brief", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          cookie,
          "x-real-ip": "198.51.100.202",
        },
        body: JSON.stringify({
          caseIds: [
            CASE_ID_1,
            CASE_ID_2,
            customCaseId,
            customCaseId.toUpperCase(),
          ],
          locale: "vi",
        }),
      })
    );

    expect(noKeyRes.status).toBe(200);
    expect(noKeyRes.headers.get("cache-control")).toBe("no-store");
    const noKeyBody = (await noKeyRes.json()) as CampaignBriefResult & {
      ok: boolean;
    };
    expect(noKeyBody.ok).toBe(true);
    expect(noKeyBody.facts.caseCount).toBe(3);
    expect(noKeyBody.advisoryTier).toBe("deterministic");
    expect(noKeyBody.model).toBeNull();
    expect(noKeyBody.regulatorNoteVi).toContain(REGULATOR_DRAFT_DISCLAIMER_VI);
    expect(noKeyBody.recommendedActionsVi).toHaveLength(3);
    expect(noKeyBody.recommendedActionsEn).toHaveLength(3);
    assertZeroLongDigitsAndZeroEmails(noKeyBody);

    // 2) Gemini hangs past 7_000ms AbortController timeout -> HTTP 200 deterministic
    vi.useFakeTimers();
    process.env.GEMINI_API_KEY = "fake-key-for-timeout";
    vi.spyOn(console, "warn").mockImplementation(() => {});

    mockGenerateContent.mockImplementationOnce(
      ({ config }: { config?: { abortSignal?: AbortSignal } }) =>
        new Promise((_resolve, reject) => {
          config?.abortSignal?.addEventListener("abort", () => {
            reject(new Error("AbortError: request timed out"));
          });
        })
    );

    const pendingPromise = campaignBriefPost(
      new Request("http://localhost/api/workspace/campaigns/brief", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          cookie,
          "x-real-ip": "198.51.100.202",
        },
        body: JSON.stringify({
          caseIds: [CASE_ID_1, CASE_ID_2],
          locale: "en",
        }),
      })
    );

    await vi.advanceTimersByTimeAsync(CAMPAIGN_BRIEF_GEMINI_TIMEOUT_MS + 100);
    const timeoutRes = await pendingPromise;

    expect(timeoutRes.status).toBe(200);
    const timeoutBody = (await timeoutRes.json()) as CampaignBriefResult & {
      ok: boolean;
    };
    expect(timeoutBody.ok).toBe(true);
    expect(timeoutBody.advisoryTier).toBe("deterministic");
    expect(timeoutBody.model).toBeNull();
    expect(timeoutBody.facts.caseCount).toBe(2);
    assertZeroLongDigitsAndZeroEmails(timeoutBody);
  });

  it("enforces 403 invalid origin, 401 missing/forged cookie, 400 invalid payload, 404 unknown cases, and 429 rate limit (10/min)", async () => {
    const cookie = await signInOpsCookie("198.51.100.203");

    // 403 Cross-Origin CSRF attempt
    const badOriginRes = await campaignBriefPost(
      new Request("http://localhost/api/workspace/campaigns/brief", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil-attacker.example",
          cookie,
          "x-real-ip": "198.51.100.203",
        },
        body: JSON.stringify({ caseIds: [CASE_ID_1] }),
      })
    );
    expect(badOriginRes.status).toBe(403);
    expect(await badOriginRes.json()).toEqual({ error: "INVALID_ORIGIN" });

    // 401 Missing Ops session cookie
    const noCookieRes = await campaignBriefPost(
      new Request("http://localhost/api/workspace/campaigns/brief", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          "x-real-ip": "198.51.100.203",
        },
        body: JSON.stringify({ caseIds: [CASE_ID_1] }),
      })
    );
    expect(noCookieRes.status).toBe(401);
    expect(await noCookieRes.json()).toEqual({ error: "UNAUTHORIZED" });

    // 401 Forged Ops session cookie
    const forgedCookieRes = await campaignBriefPost(
      new Request("http://localhost/api/workspace/campaigns/brief", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          cookie: `${OPS_SESSION_COOKIE_NAME}=forged.0000`,
          "x-real-ip": "198.51.100.203",
        },
        body: JSON.stringify({ caseIds: [CASE_ID_1] }),
      })
    );
    expect(forgedCookieRes.status).toBe(401);

    // 400 Invalid UUID in caseIds (consumes #1 of 10 rate-limit tokens for IP .204)
    const badInputRes = await campaignBriefPost(
      new Request("http://localhost/api/workspace/campaigns/brief", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          cookie,
          "x-real-ip": "198.51.100.204",
        },
        body: JSON.stringify({ caseIds: ["not-a-uuid"] }),
      })
    );
    expect(badInputRes.status).toBe(400);
    expect(await badInputRes.json()).toMatchObject({ error: "INVALID_INPUT" });

    // 404 Non-existent case IDs (consumes #2 of 10 rate-limit tokens for IP .204)
    const notFoundRes = await campaignBriefPost(
      new Request("http://localhost/api/workspace/campaigns/brief", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          cookie,
          "x-real-ip": "198.51.100.204",
        },
        body: JSON.stringify({ caseIds: [MISSING_CASE_ID] }),
      })
    );
    expect(notFoundRes.status).toBe(404);
    expect(await notFoundRes.json()).toEqual({ error: "CASES_NOT_FOUND" });

    // 429 Rate Limit: 10 requests allowed per 60s on fresh IP .205, 11th returns 429
    for (let i = 0; i < 10; i += 1) {
      const okRes = await campaignBriefPost(
        new Request("http://localhost/api/workspace/campaigns/brief", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost",
            cookie,
            "x-real-ip": "198.51.100.205",
          },
          body: JSON.stringify({ caseIds: [CASE_ID_1, CASE_ID_2] }),
        })
      );
      expect(okRes.status).toBe(200);
    }

    const throttledRes = await campaignBriefPost(
      new Request("http://localhost/api/workspace/campaigns/brief", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          cookie,
          "x-real-ip": "198.51.100.205",
        },
        body: JSON.stringify({ caseIds: [CASE_ID_1, CASE_ID_2] }),
      })
    );
    expect(throttledRes.status).toBe(429);
    expect(throttledRes.headers.get("retry-after")).toBeTruthy();
    expect(await throttledRes.json()).toEqual({
      error: "RATE_LIMIT_EXCEEDED",
    });
  });
});
