import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import {
  ActionCard,
  getActionStepsForVerdict,
} from "@/components/shield/action-card";
import type { AnalyzeApiResponse } from "@/components/shield/types";
import { VerdictPanel } from "@/components/shield/verdict-panel";
import {
  scanWithProgressiveStream,
  SLOW_AI_THRESHOLD_MS,
} from "@/lib/client/analyze-stream";
import { DEMO_SCENARIOS } from "@/lib/client/demo-scenarios";
import {
  ANALYZE_NDJSON_HEADERS,
  buildPreliminaryAnalyzeResponse,
  createAnalyzeStreamResponse,
  type AnalyzeStreamFinalChunk,
  type AnalyzeStreamTier1Chunk,
} from "@/lib/core/analyze-stream-encoder";
import { resetRateLimitStore } from "@/lib/core/rate-limit";
import { evaluateTier1Scan } from "@/lib/core/rule-engine";
import type { VerdictLevel } from "@/lib/db/schema";
import {
  getActiveFraudRules,
  getIocSightings,
  persistScanCaseWithIocs,
} from "@/lib/db/queries";
import { DICTIONARIES, SUPPORTED_LOCALES } from "@/lib/i18n";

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
    getIocSightings: vi.fn(),
    persistScanCaseWithIocs: vi.fn(),
  };
});

const ORIGINAL_GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const ORIGINAL_GEMINI_PRIMARY = process.env.GEMINI_PRIMARY_MODEL;

function restoreEnv(key: string, value: string | undefined): void {
  const envMap = process.env as Record<string, string | undefined>;
  if (value === undefined) {
    delete envMap[key];
  } else {
    envMap[key] = value;
  }
}

function collectLeafPaths(
  node: unknown,
  prefix = ""
): Array<{ path: string; value: unknown }> {
  if (node !== null && typeof node === "object" && !Array.isArray(node)) {
    const entries = Object.entries(node as Record<string, unknown>).sort(
      ([a], [b]) => a.localeCompare(b)
    );
    return entries.flatMap(([key, child]) =>
      collectLeafPaths(child, prefix ? `${prefix}.${key}` : key)
    );
  }
  return [{ path: prefix, value: node }];
}

function makeSamplePreliminary(
  verdict: VerdictLevel = "WARN",
  riskScore = 45
): AnalyzeApiResponse {
  const tier1 = evaluateTier1Scan({
    text: "Shipper bao chuyen khoan phi the hoi vien",
    locale: "vi",
  });
  const base = buildPreliminaryAnalyzeResponse({
    tier1,
    locale: "vi",
    hasImage: false,
    rulesUnavailable: false,
    iocSightings: [],
    latencySoFarMs: 12,
    latencyBreakdownSoFar: { dbReadMs: 3, tier1Ms: 5, reputationMs: 4 },
  });
  return {
    ...base,
    verdict,
    riskScore,
    tier1Verdict: verdict,
    tier1RiskScore: riskScore,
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
      caseId: "11111111-1111-4111-8111-000000000101",
      status: "open",
      createdAt: new Date("2026-11-28T09:00:00Z"),
    });
  delete (process.env as Record<string, string | undefined>).GEMINI_API_KEY;
});

afterEach(() => {
  restoreEnv("GEMINI_API_KEY", ORIGINAL_GEMINI_API_KEY);
  restoreEnv("GEMINI_PRIMARY_MODEL", ORIGINAL_GEMINI_PRIMARY);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Slice 5E — Progressive NDJSON Streaming, ActionCard & Human-Centered UX", () => {
  it("keeps default POST /api/analyze as standard JSON while emitting 2-phase NDJSON on ?stream=1", async () => {
    process.env.GEMINI_API_KEY = "fake-key-for-stream";
    process.env.GEMINI_PRIMARY_MODEL = "gemini-3.5-flash-lite";

    mockGenerateContent.mockImplementation(() =>
      Promise.resolve({
        text: JSON.stringify({
          riskScore: 95,
          verdict: "BLOCK",
          explanationVi:
            "Ảnh chụp và tin nhắn giả danh cơ quan công an yêu cầu cài VNeID giả mạo.",
          explanationEn:
            "Screenshot and chat impersonate police requesting a fake VNeID install.",
          manipulationTacticsVi: ["Giả danh Công an", "Ép cài ứng dụng lạ"],
          manipulationTacticsEn: ["Police impersonation", "Malicious app lure"],
          extractedRecipientName: null,
          extractedChatSummaryVi: null,
          extractedChatSummaryEn: null,
          scamCategory: "impersonation_police_vneid",
          reverseQuestionsVi: [
            "Công an có làm việc qua Zalo cá nhân không?",
            "Liên kết có thuộc cổng dịch vụ công .gov.vn không?",
            "Bạn đã hỏi người thân trước khi chuyển tiền chưa?",
          ],
          reverseQuestionsEn: [
            "Do police work via personal chat accounts?",
            "Is the link an official .gov.vn portal?",
            "Have you consulted family before transferring?",
          ],
        }),
      })
    );

    const demo = DEMO_SCENARIOS[0]!;

    // 1) Default POST /api/analyze -> application/json (100% backward-compatible)
    const jsonRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "198.51.100.210",
        },
        body: JSON.stringify({
          text: "Chuyen nham 500k nho hoan lai giup",
          locale: "vi",
        }),
      })
    );
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get("content-type")).toContain("application/json");
    const jsonPayload = (await jsonRes.json()) as AnalyzeApiResponse;
    expect(jsonPayload.verdict).toBe("BLOCK");
    expect(jsonPayload.tier1Verdict).toBeDefined();
    expect(typeof jsonPayload.tier1RiskScore).toBe("number");

    // 2) Streaming POST /api/analyze?stream=1 -> application/x-ndjson (2 lines)
    const streamRes = await analyzePost(
      new Request("http://localhost/api/analyze?stream=1", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "198.51.100.211",
        },
        body: JSON.stringify({
          rawQrPayload: demo.rawQrPayload,
          text: demo.text,
          amountVnd: demo.amountVnd,
          locale: "vi",
        }),
      })
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get("content-type")).toBe(
      ANALYZE_NDJSON_HEADERS["Content-Type"]
    );
    expect(streamRes.headers.get("cache-control")).toBe("no-store");
    expect(streamRes.headers.get("x-accel-buffering")).toBe("no");

    const rawText = await streamRes.text();
    const lines = rawText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    expect(lines).toHaveLength(2);

    const chunk1 = JSON.parse(lines[0]!) as AnalyzeStreamTier1Chunk;
    const chunk2 = JSON.parse(lines[1]!) as AnalyzeStreamFinalChunk;
    expect(chunk1.phase).toBe("tier1");
    expect(chunk1.preliminary.persisted).toBe(false);
    expect(chunk2.phase).toBe("final");
    expect(chunk2.final.verdict).toBe("BLOCK");
    expect(chunk2.final.tier1Verdict).toBe(chunk1.tier1Verdict);
    expect(chunk2.final.tier1RiskScore).toBe(chunk1.tier1RiskScore);
  });

  it("reassembles arbitrarily fragmented NDJSON & multi-byte UTF-8 chunks in scanWithProgressiveStream", async () => {
    const preliminary = makeSamplePreliminary("WARN", 45);
    const finalPayload: AnalyzeApiResponse = {
      ...preliminary,
      caseId: "22222222-2222-4222-8222-000000000202",
      persisted: true,
      caseStatus: "open",
      verdict: "BLOCK",
      riskScore: 95,
      tierUsed: "tier2_primary",
      modelUsed: "gemini-3.5-flash-lite",
      explanationVi:
        "Đối tượng giả danh ngân hàng gửi ảnh biên lai giả — tuyệt đối dừng chuyển khoản!",
      explanation:
        "Đối tượng giả danh ngân hàng gửi ảnh biên lai giả — tuyệt đối dừng chuyển khoản!",
    };

    const fullResponse = createAnalyzeStreamResponse({
      tier1Verdict: "WARN",
      tier1RiskScore: 45,
      preliminary,
      computeFinal: async () => finalPayload,
    });
    const fullBytes = new Uint8Array(await fullResponse.arrayBuffer());

    // Slice the raw UTF-8 byte array into small 13-byte fragments so JSON tokens and
    // 3-byte Vietnamese UTF-8 characters are split mid-sequence across chunks.
    const fragmentedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        const step = 13;
        for (let offset = 0; offset < fullBytes.length; offset += step) {
          controller.enqueue(fullBytes.subarray(offset, offset + step));
        }
        controller.close();
      },
    });

    const events: string[] = [];
    let capturedTier1: AnalyzeStreamTier1Chunk | null = null;
    let capturedFinal: AnalyzeStreamFinalChunk | null = null;

    const outcome = await scanWithProgressiveStream(
      { text: "test", locale: "vi" },
      {
        fetchImpl: async () =>
          new Response(fragmentedStream, {
            status: 200,
            headers: ANALYZE_NDJSON_HEADERS,
          }),
        onTier1: (c) => {
          events.push("tier1");
          capturedTier1 = c;
        },
        onFinal: (c) => {
          events.push("final");
          capturedFinal = c;
        },
      }
    );

    expect(events).toEqual(["tier1", "final"]);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.data.verdict).toBe("BLOCK");
      expect(outcome.data.riskScore).toBe(95);
      expect(outcome.data.tier1Verdict).toBe("WARN");
      expect(outcome.data.tier1RiskScore).toBe(45);
      expect(outcome.data.explanationVi).toBe(finalPayload.explanationVi);
      expect(outcome.data.explanationVi).not.toContain("\uFFFD");
    }
    expect(capturedTier1).not.toBeNull();
    expect(capturedFinal).not.toBeNull();
  });

  it("falls back cleanly to application/json and fires onSlowAi after 6_000ms using vi.useFakeTimers()", async () => {
    const sampleJson: AnalyzeApiResponse = {
      ...makeSamplePreliminary("COOLING_OFF", 65),
      caseId: "33333333-3333-4333-8333-000000000303",
      persisted: true,
      caseStatus: "open",
    };

    const onTier1Json = vi.fn();
    const onFinalJson = vi.fn();
    const onSlowJson = vi.fn();

    // 1) Fallback when server responds with standard application/json
    const jsonOutcome = await scanWithProgressiveStream(
      { text: "fallback json test", locale: "vi" },
      {
        fetchImpl: async () =>
          new Response(JSON.stringify(sampleJson), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        onTier1: onTier1Json,
        onFinal: onFinalJson,
        onSlowAi: onSlowJson,
      }
    );

    expect(jsonOutcome.ok).toBe(true);
    expect(onTier1Json).not.toHaveBeenCalled();
    expect(onSlowJson).not.toHaveBeenCalled();
    expect(onFinalJson).toHaveBeenCalledTimes(1);
    if (jsonOutcome.ok) {
      expect(jsonOutcome.data.verdict).toBe("COOLING_OFF");
      expect(jsonOutcome.data.tier1Verdict).toBe("COOLING_OFF");
    }

    // 2) Slow AI > 6_000ms triggers onSlowAi before final arrives
    vi.useFakeTimers();
    const preliminary = makeSamplePreliminary("ALLOW", 10);
    const upgradedFinal: AnalyzeApiResponse = {
      ...preliminary,
      verdict: "BLOCK",
      riskScore: 92,
      tierUsed: "tier2_primary",
      modelUsed: "gemini-3.5-flash-lite",
    };

    let resolveDelayedFinal!: (val: AnalyzeApiResponse) => void;
    const delayedFinalPromise = new Promise<AnalyzeApiResponse>((resolve) => {
      resolveDelayedFinal = resolve;
    });

    const onTier1Slow = vi.fn();
    const onSlowAi = vi.fn();
    const onFinalSlow = vi.fn();

    const scanPromise = scanWithProgressiveStream(
      { text: "slow image ocr", locale: "vi" },
      {
        fetchImpl: async () =>
          createAnalyzeStreamResponse({
            tier1Verdict: "ALLOW",
            tier1RiskScore: 10,
            preliminary,
            computeFinal: () => delayedFinalPromise,
          }),
        onTier1: onTier1Slow,
        onSlowAi,
        onFinal: onFinalSlow,
      }
    );

    // Flush microtasks for Line 1 (phase: "tier1")
    await vi.advanceTimersByTimeAsync(50);
    expect(onTier1Slow).toHaveBeenCalledTimes(1);
    expect(onSlowAi).not.toHaveBeenCalled();
    expect(onFinalSlow).not.toHaveBeenCalled();

    // Advance to 5,999ms total -> still before 6,000ms threshold
    await vi.advanceTimersByTimeAsync(SLOW_AI_THRESHOLD_MS - 51);
    expect(onSlowAi).not.toHaveBeenCalled();

    // Cross 6,000ms threshold -> onSlowAi fires once
    await vi.advanceTimersByTimeAsync(2);
    expect(onSlowAi).toHaveBeenCalledTimes(1);
    expect(onFinalSlow).not.toHaveBeenCalled();

    // Complete Phase 2 -> onFinal fires and stream resolves
    resolveDelayedFinal(upgradedFinal);
    await vi.advanceTimersByTimeAsync(10);
    const slowOutcome = await scanPromise;

    expect(onFinalSlow).toHaveBeenCalledTimes(1);
    expect(slowOutcome.ok).toBe(true);
    if (slowOutcome.ok) {
      expect(slowOutcome.data.verdict).toBe("BLOCK");
      expect(slowOutcome.data.tier1Verdict).toBe("ALLOW");
      expect(slowOutcome.data.tier1RiskScore).toBe(10);
    }
  });

  it("renders ActionCard & VerdictPanel with zero unverified hotline numbers and maintains 100% VI/EN dictionary parity", () => {
    const verdicts: readonly VerdictLevel[] = [
      "BLOCK",
      "COOLING_OFF",
      "WARN",
      "ALLOW",
    ];
    // Rejects any hotline/phone digit sequence (e.g. 1800xxxx, 1900xxxx, 113, 024..., 09..., +84..., or >=3 consecutive digits)
    const forbiddenPhoneOrHotlineRegex =
      /(?:\b(?:1800|1900|113|114|115)\d*\b|\+84\d+|\b0\d{7,10}\b|\d{3,})/;

    for (const locale of SUPPORTED_LOCALES) {
      for (const verdict of verdicts) {
        const actionData = getActionStepsForVerdict(verdict, locale);
        expect(actionData.steps.length).toBeGreaterThanOrEqual(3);

        const html = renderToStaticMarkup(
          createElement(ActionCard, { verdict, localeOverride: locale })
        );
        const visibleText = html.replace(/<[^>]+>/g, " ");
        expect(visibleText).toContain(actionData.heading);
        expect(visibleText).toContain(actionData.badge);
        expect(visibleText).not.toMatch(forbiddenPhoneOrHotlineRegex);
      }
    }

    // Verify VerdictPanel renders AI Lift Diff Badge, ActionCard, similarScripts, and hides TTS in SSR
    const elevatedResult: AnalyzeApiResponse = {
      ...makeSamplePreliminary("WARN", 45),
      verdict: "BLOCK",
      riskScore: 95,
      tierUsed: "tier2_primary",
      modelUsed: "gemini-3.5-flash-lite",
      tier1Verdict: "WARN",
      tier1RiskScore: 45,
      similarScripts: [
        {
          id: "sc-01",
          group: "impersonation_police_vneid",
          snippet: "Yêu cầu tải ứng dụng dịch vụ công .apk để định danh mức 2",
          similarity: 0.89,
        },
      ],
    };

    const panelHtml = renderToStaticMarkup(
      createElement(VerdictPanel, {
        result: elevatedResult,
        checkedQuestions: [false, false, false],
        onToggleQuestion: () => {},
        streamStatus: "done",
      })
    );
    expect(panelHtml).toContain(
      "Luật tĩnh: WARN 45 → Gemini AI nâng lên: BLOCK 95"
    );
    expect(panelHtml).toContain("Việc cần làm ngay");
    expect(panelHtml).toContain("Giống kịch bản đã cảnh báo");
    expect(panelHtml).toContain("89%");
    expect(panelHtml).not.toContain('data-testid="tts-speak-button"');

    // Clean ALLOW 0 -> ALLOW 10 must NOT claim AI elevated risk
    const cleanAllowResult: AnalyzeApiResponse = {
      ...makeSamplePreliminary("ALLOW", 0),
      verdict: "ALLOW",
      riskScore: 10,
      tierUsed: "tier2_primary",
      modelUsed: "gemini-3.5-flash-lite",
      tier1Verdict: "ALLOW",
      tier1RiskScore: 0,
    };
    const cleanAllowHtml = renderToStaticMarkup(
      createElement(VerdictPanel, {
        result: cleanAllowResult,
        checkedQuestions: [false, false, false],
        onToggleQuestion: () => {},
        streamStatus: "done",
      })
    );
    expect(cleanAllowHtml).not.toContain("Gemini AI nâng lên");
    expect(cleanAllowHtml).toContain(
      "Giữ mức bảo vệ sau kiểm tra AI: ALLOW 10"
    );

    // Full recursive leaf-key parity check across VI and EN dictionaries
    const viLeaves = collectLeafPaths(DICTIONARIES.vi);
    const enLeaves = collectLeafPaths(DICTIONARIES.en);
    expect(viLeaves.map((item) => item.path)).toEqual(
      enLeaves.map((item) => item.path)
    );
    for (const leaf of [...viLeaves, ...enLeaves]) {
      expect(typeof leaf.value).toBe("string");
      expect(String(leaf.value).trim().length).toBeGreaterThan(0);
    }
  });

  it("enforces Image-Only WARN (30) safety hold during Phase 1 / mid-stream EOF and localizes preliminary tactic labels", async () => {
    const cleanTier1 = evaluateTier1Scan({ text: "", locale: "vi" });
    expect(cleanTier1.verdict).toBe("ALLOW");

    const imagePrelim = buildPreliminaryAnalyzeResponse({
      tier1: cleanTier1,
      locale: "vi",
      hasImage: true,
      rulesUnavailable: false,
      iocSightings: [],
      latencySoFarMs: 8,
      latencyBreakdownSoFar: { dbReadMs: 2, tier1Ms: 4, reputationMs: 2 },
    });
    // Phase 1 holds uninspected screenshot at WARN 30 while preserving raw tier1Verdict = ALLOW
    expect(imagePrelim.verdict).toBe("WARN");
    expect(imagePrelim.riskScore).toBe(30);
    expect(imagePrelim.tier1Verdict).toBe("ALLOW");
    expect(imagePrelim.tier1RiskScore).toBe(0);

    // Localized Phase 1 tactic labels (no raw uppercase enum codes)
    const policeTier1 = evaluateTier1Scan({
      text: DEMO_SCENARIOS[0]!.text,
      locale: "vi",
    });
    const policePrelim = buildPreliminaryAnalyzeResponse({
      tier1: policeTier1,
      locale: "vi",
      hasImage: false,
      rulesUnavailable: false,
      iocSightings: [],
      latencySoFarMs: 9,
      latencyBreakdownSoFar: { dbReadMs: 2, tier1Ms: 5, reputationMs: 2 },
    });
    expect(policePrelim.manipulationTacticsVi.join(" | ")).not.toContain(
      "IMPERSONATION_POLICE_VNEID"
    );
    expect(policePrelim.manipulationTacticsVi.join(" | ")).toContain(
      "Mạo danh Công an"
    );

    // Mid-stream premature EOF on an image scan still preserves >= WARN 30 floor & provider_error reason
    const line1Only = `${JSON.stringify({
      phase: "tier1",
      tier1Verdict: "ALLOW",
      tier1RiskScore: 0,
      preliminary: {
        ...imagePrelim,
        verdict: "ALLOW",
        riskScore: 0,
      },
    })}\n`;
    const truncatedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(line1Only));
        controller.close();
      },
    });

    const truncatedOutcome = await scanWithProgressiveStream(
      {
        imageBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
        imageMimeType: "image/png",
        locale: "vi",
      },
      {
        fetchImpl: async () =>
          new Response(truncatedStream, {
            status: 200,
            headers: ANALYZE_NDJSON_HEADERS,
          }),
      }
    );
    expect(truncatedOutcome.ok).toBe(true);
    if (truncatedOutcome.ok) {
      expect(truncatedOutcome.data.verdict).toBe("WARN");
      expect(truncatedOutcome.data.riskScore).toBeGreaterThanOrEqual(30);
      expect(truncatedOutcome.data.fallbackReason).toBe("provider_error");
    }
  });
});
