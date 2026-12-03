import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import type { AnalyzeApiResponse } from "@/components/shield/types";
import {
  buildFraudEntityGraph,
  SEMANTIC_CLUSTER_THRESHOLD,
  type WorkspaceCaseWithIocs,
} from "@/lib/core/entity-graph";
import { computeIocKey } from "@/lib/core/prompt-guard";
import { resetRateLimitStore } from "@/lib/core/rate-limit";
import {
  applyIocReputation,
  applySemanticMatch,
  evaluateTier1Scan,
} from "@/lib/core/rule-engine";
import {
  COMPACT_VECTOR_DIM,
  computeSemanticMatchWeight,
  cosineSimilarityInt8,
  matchSemanticScamScript,
  normalizeL2Vector,
  quantizeL2VectorToInt8,
  rankSimilarScamScripts,
  SEMANTIC_EMBEDDING_DIM,
  SEMANTIC_EMBEDDING_MODEL,
  SEMANTIC_SIMILARITY_CEILING,
  SEMANTIC_SIMILARITY_FLOOR,
  type ScamCorpusEntry,
} from "@/lib/core/semantic-matcher";
import {
  getActiveFraudRules,
  getIocSightings,
  persistScanCaseWithIocs,
} from "@/lib/db/queries";
import {
  buildMaskedSnippet,
  loadAllowedScamSeedRows,
} from "../scripts/build-scam-embeddings";

function makeBasisVector(
  dim: number,
  activeIndices: number[],
  values?: number[]
): number[] {
  const vec = new Array<number>(dim).fill(0);
  activeIndices.forEach((idx, i) => {
    if (idx >= 0 && idx < dim) {
      vec[idx] = values?.[i] ?? 1;
    }
  });
  return vec;
}

function makeQuantizedBasis(
  dim: number,
  activeIndices: number[],
  values?: number[]
): number[] {
  const raw = makeBasisVector(dim, activeIndices, values);
  let normSq = 0;
  for (const v of raw) normSq += v * v;
  const norm = Math.sqrt(normSq) || 1;
  return raw.map((v) => {
    const q = Math.max(-127, Math.min(127, Math.round((v / norm) * 127)));
    return q === 0 ? 0 : q;
  });
}

const { mockGenerateContent, mockEmbedContent, SYNTHETIC_CORPUS_ENTRIES } =
  vi.hoisted(() => {
    const buildBasisInt8 = (dim: number, indices: number[]): number[] => {
      const vec = new Array<number>(dim).fill(0);
      const val = Math.round((1 / Math.sqrt(indices.length)) * 127);
      for (const idx of indices) {
        vec[idx] = val;
      }
      return vec;
    };

    const entries: ScamCorpusEntry[] = [
      {
        id: "EVAL-01",
        group: "impersonation_police_vneid",
        titleSnippet: "Giả danh cán bộ Công an yêu cầu xác minh VNeID và chuyển tiền",
        vecInt8: buildBasisInt8(768, [0, 1, 2, 3]),
      },
      {
        id: "EVAL-06",
        group: "fake_shipper_fee",
        titleSnippet: "Giả shipper báo bấm nhầm thẻ hội viên yêu cầu đóng phí hủy",
        vecInt8: buildBasisInt8(768, [10, 11, 12, 13]),
      },
      {
        id: "HOLD-11",
        group: "task_scam_ctv",
        titleSnippet: "Đơn cộng tác viên bị treo vốn yêu cầu nạp thêm tiền mở khóa",
        vecInt8: buildBasisInt8(768, [20, 21, 22, 23]),
      },
    ];

    return {
      mockGenerateContent: vi.fn(),
      mockEmbedContent: vi.fn(),
      SYNTHETIC_CORPUS_ENTRIES: entries,
    };
  });

vi.mock("@/lib/core/scam-corpus.json", () => ({
  default: {
    version: 1,
    model: "gemini-embedding-001",
    dim: 768,
    entries: SYNTHETIC_CORPUS_ENTRIES,
  },
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
      embedContent: mockEmbedContent,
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

function restoreEnv(key: string, value: string | undefined): void {
  const envMap = process.env as Record<string, string | undefined>;
  if (value === undefined) {
    delete envMap[key];
  } else {
    envMap[key] = value;
  }
}

beforeEach(() => {
  resetRateLimitStore();
  mockGenerateContent.mockReset();
  mockEmbedContent.mockReset();
  vi.mocked(getActiveFraudRules).mockReset().mockResolvedValue([]);
  vi.mocked(getIocSightings).mockReset().mockResolvedValue([]);
  vi.mocked(persistScanCaseWithIocs)
    .mockReset()
    .mockResolvedValue({
      caseId: "66666666-6666-4666-8666-000000000001",
      status: "open",
      createdAt: new Date("2026-12-03T02:00:00Z"),
    });
  delete (process.env as Record<string, string | undefined>).GEMINI_API_KEY;
});

afterEach(() => {
  restoreEnv("GEMINI_API_KEY", ORIGINAL_GEMINI_API_KEY);
  vi.restoreAllMocks();
});

describe("Slice 5B — Offline Vector Quantization, Cosine, Weighting & Leave-One-Out", () => {
  it("normalizes and quantizes vectors to symmetric int8 [-127, 127] without -0 artifacts", () => {
    const q1 = quantizeL2VectorToInt8([3, 4, 0, -0]);
    expect(q1).toEqual([76, 102, 0, 0]);
    expect(Object.is(q1[3], 0)).toBe(true);

    // Zero or non-finite vectors degrade safely to all zeros
    expect(quantizeL2VectorToInt8([0, 0, 0])).toEqual([0, 0, 0]);
    expect(quantizeL2VectorToInt8([Number.NaN, 1])).toEqual([0, 0]);
    expect(quantizeL2VectorToInt8([])).toEqual([]);

    // 768-d unit vector stays in [-127, 127]
    const raw768 = makeBasisVector(768, [0, 5, 100], [1, -2, 3]);
    const q768 = quantizeL2VectorToInt8(raw768);
    expect(q768).toHaveLength(768);
    for (const val of q768) {
      expect(Number.isInteger(val)).toBe(true);
      expect(val).toBeGreaterThanOrEqual(-127);
      expect(val).toBeLessThanOrEqual(127);
    }
  });

  it("computes accurate cosineSimilarityInt8 for identical, orthogonal, opposite, and malformed vectors", () => {
    const query = normalizeL2Vector(makeBasisVector(768, [0, 1, 2, 3]));
    const sameInt8 = quantizeL2VectorToInt8(makeBasisVector(768, [0, 1, 2, 3]));
    const orthoInt8 = quantizeL2VectorToInt8(makeBasisVector(768, [10, 11, 12, 13]));
    const oppositeInt8 = sameInt8.map((v) => -v);

    expect(cosineSimilarityInt8(query, sameInt8)).toBeGreaterThan(0.999);
    expect(cosineSimilarityInt8(query, orthoInt8)).toBe(0);
    expect(cosineSimilarityInt8(query, oppositeInt8)).toBeLessThan(-0.999);

    // Guard cases: dimension mismatch or zero vector -> 0
    expect(cosineSimilarityInt8([1, 0], [127, 0, 0])).toBe(0);
    expect(cosineSimilarityInt8([0, 0], [127, 0])).toBe(0);
    expect(cosineSimilarityInt8([], [])).toBe(0);
  });

  it("computes exact computeSemanticMatchWeight ramp from the dev-calibrated SEMANTIC_SIMILARITY_FLOOR to SEMANTIC_SIMILARITY_CEILING", () => {
    // Calibrated on the 29 clean golden + holdout rows only (max clean cosine 0.8978): floor 0.90, ceiling 0.97.
    expect(SEMANTIC_SIMILARITY_FLOOR).toBe(0.9);
    expect(SEMANTIC_SIMILARITY_CEILING).toBe(
      Math.min(0.98, Number((SEMANTIC_SIMILARITY_FLOOR + 0.07).toFixed(2)))
    );

    const mid = (SEMANTIC_SIMILARITY_FLOOR + SEMANTIC_SIMILARITY_CEILING) / 2;
    expect(computeSemanticMatchWeight(-0.2)).toBe(0);
    expect(computeSemanticMatchWeight(0)).toBe(0);
    expect(computeSemanticMatchWeight(0.8978)).toBe(0);
    expect(computeSemanticMatchWeight(SEMANTIC_SIMILARITY_FLOOR - 0.001)).toBe(0);
    expect(computeSemanticMatchWeight(SEMANTIC_SIMILARITY_FLOOR)).toBe(0);
    expect([27, 28]).toContain(computeSemanticMatchWeight(mid));
    expect(computeSemanticMatchWeight(SEMANTIC_SIMILARITY_CEILING)).toBe(55);
    expect(computeSemanticMatchWeight(0.995)).toBe(55);
    expect(computeSemanticMatchWeight(Number.NaN)).toBe(0);
  });

  it("supports excludeId leave-one-out ranking in rankSimilarScamScripts", () => {
    const queryVec = normalizeL2Vector(
      makeBasisVector(768, [0, 1, 2, 3, 10], [1, 1, 1, 1, 0.5])
    );

    const withSelf = rankSimilarScamScripts(queryVec, SYNTHETIC_CORPUS_ENTRIES, {
      topK: 3,
    });
    expect(withSelf).toHaveLength(3);
    expect(withSelf[0]?.id).toBe("EVAL-01");
    expect(withSelf[0]?.similarity).toBeGreaterThan(0.95);

    const leaveOneOut = rankSimilarScamScripts(
      queryVec,
      SYNTHETIC_CORPUS_ENTRIES,
      { excludeId: "EVAL-01", topK: 3 }
    );
    expect(leaveOneOut.map((m) => m.id)).not.toContain("EVAL-01");
    expect(leaveOneOut[0]?.id).toBe("EVAL-06");
  });

  it("loads exactly 45 scam rows from eval-golden-40 + eval-holdout-34 without touching eval-hard-40", () => {
    const seedRows = loadAllowedScamSeedRows();
    expect(seedRows).toHaveLength(45);
    expect(seedRows.every((r) => r.isScam)).toBe(true);
    expect(seedRows.some((r) => r.id.startsWith("HARD-"))).toBe(false);

    const snippet = buildMaskedSnippet(
      "Liên hệ SĐT 0912345678 STK 1903123456789 để chuyển khoản ngay"
    );
    expect(snippet).not.toContain("0912345678");
    expect(snippet).not.toContain("1903123456789");
  });
});

describe("Slice 5B — applySemanticMatch Noisy-OR Fusion, Hard Cap 79 & Monotonic Floor", () => {
  const cleanTier1 = () =>
    evaluateTier1Scan({
      text: "Chuyển giúp mình khoản này xử lý hồ sơ nhanh trong chiều nay nhé",
      activeRules: [],
      locale: "vi",
    });

  it("returns unchanged tier1 reference when weight is 0 or matches is empty", () => {
    const base = cleanTier1();
    expect(
      applySemanticMatch(base, { matches: [], maxSimilarity: 0, weight: 0 })
    ).toBe(base);
    expect(
      applySemanticMatch(base, {
        matches: [{ id: "EVAL-01", group: "impersonation_police_vneid", snippet: "x", similarity: 0.5 }],
        maxSimilarity: 0.5,
        weight: 0,
      })
    ).toBe(base);
  });

  it("fuses SEMANTIC_SCAM_SCRIPT_MATCH via Noisy-OR, enforces hard ceiling 79, and never lowers tier1", () => {
    const base = cleanTier1();
    expect(base.verdict).toBe("ALLOW");
    expect(base.riskScore).toBe(0);

    const highMatch = applySemanticMatch(base, {
      matches: [
        {
          id: "EVAL-01",
          group: "impersonation_police_vneid",
          snippet: "Giả danh cán bộ Công an",
          similarity: 0.93,
        },
      ],
      maxSimilarity: 0.93,
      weight: 55,
    });
    expect(highMatch.riskScore).toBe(55);
    expect(highMatch.verdict).toBe("COOLING_OFF");
    expect(highMatch.evidenceBundle.heuristicSignals).toContainEqual(
      expect.objectContaining({
        code: "SEMANTIC_SCAM_SCRIPT_MATCH",
        category: "semantic_match",
        weight: 55,
      })
    );
    // Input tier1 remains unmutated
    expect(base.evidenceBundle.heuristicSignals).toHaveLength(0);

    // Combined with high IOC reputation (65) -> raw Noisy-OR([65, 55]) = 84, capped strictly at 79 COOLING_OFF (never BLOCK)
    const repBoosted = applyIocReputation(base, [
      {
        entityType: "bank_account",
        entityKey: computeIocKey("bank_account", "970422:889900776655"),
        entityDisplay: "MB · ****6655",
        sightingCount: 4,
        lastSeenAt: new Date("2026-12-02T10:00:00Z"),
      },
    ]);
    expect(repBoosted.riskScore).toBe(65);

    const combined = applySemanticMatch(repBoosted, {
      matches: [
        {
          id: "EVAL-06",
          group: "fake_shipper_fee",
          snippet: "Giả shipper hủy thẻ",
          similarity: 0.94,
        },
      ],
      maxSimilarity: 0.94,
      weight: 55,
    });
    expect(combined.riskScore).toBe(79);
    expect(combined.verdict).toBe("COOLING_OFF");
    expect(combined.verdict).not.toBe("BLOCK");

    // Existing Tier 1 BLOCK (>= 85) is NEVER lowered to 79
    const tier1Block = evaluateTier1Scan({
      text: "Công an yêu cầu cài đặt tại https://vneid-capnhat.top/vneid.apk ngay lập tức",
      activeRules: [],
      locale: "vi",
    });
    expect(tier1Block.verdict).toBe("BLOCK");
    expect(tier1Block.riskScore).toBeGreaterThanOrEqual(85);

    const afterSemanticOnBlock = applySemanticMatch(tier1Block, {
      matches: [
        {
          id: "EVAL-01",
          group: "impersonation_police_vneid",
          snippet: "Giả danh cán bộ Công an",
          similarity: 0.91,
        },
      ],
      maxSimilarity: 0.91,
      weight: 55,
    });
    expect(afterSemanticOnBlock.riskScore).toBe(tier1Block.riskScore);
    expect(afterSemanticOnBlock.verdict).toBe("BLOCK");
  });
});

describe("Slice 5B — matchSemanticScamScript & POST /api/analyze Parallel Fail-Open", () => {
  it("short-circuits on short text (<25 chars), missing API key, or empty corpus with 0 network calls", async () => {
    const shortRes = await matchSemanticScamScript({
      rawText: "Chuyển 50k ăn trưa",
      apiKey: "fake-key",
    });
    expect(shortRes).toEqual({
      matches: [],
      maxSimilarity: 0,
      weight: 0,
      compactVector256: null,
      embeddingMs: 0,
    });

    const noKeyRes = await matchSemanticScamScript({
      rawText: "Nội dung tin nhắn đủ dài hơn hai mươi lăm ký tự để kiểm tra",
    });
    expect(noKeyRes.matches).toEqual([]);
    expect(noKeyRes.compactVector256).toBeNull();

    const emptyCorpusRes = await matchSemanticScamScript({
      rawText: "Nội dung tin nhắn đủ dài hơn hai mươi lăm ký tự để kiểm tra",
      apiKey: "fake-key",
      corpus: [],
    });
    expect(emptyCorpusRes.matches).toEqual([]);
    expect(mockEmbedContent).not.toHaveBeenCalled();
  });

  it("excludes matching corpus entry when excludeId is forwarded through matchSemanticScamScript", async () => {
    const queryFloat768 = makeBasisVector(768, [0, 1, 2, 3, 10], [1, 1, 1, 1, 0.5]);
    mockEmbedContent.mockResolvedValueOnce({
      embeddings: [{ values: queryFloat768 }],
    });

    const leaveOneOutRes = await matchSemanticScamScript({
      rawText: "Giả danh cán bộ Công an yêu cầu xác minh VNeID và chuyển tiền ngay",
      apiKey: "fake-exclude-id-key",
      excludeId: "EVAL-01",
    });

    expect(mockEmbedContent).toHaveBeenCalledTimes(1);
    expect(leaveOneOutRes.matches.map((m) => m.id)).not.toContain("EVAL-01");
    expect(leaveOneOutRes.matches[0]?.id).toBe("EVAL-06");
  });

  it("RAG Advisory (v2): embeds masked text, persists compactVector256, sends semanticRagHints to Gemini, and never forces a clean ALLOW up to WARN", async () => {
    process.env.GEMINI_API_KEY = "fake-embedding-and-analyze-key";

    // Return a 768d vector matching EVAL-01 (indices [0,1,2,3]) => cosine ~1.0 > SEMANTIC_SIMILARITY_FLOOR
    const matchedFloat768 = makeBasisVector(768, [0, 1, 2, 3], [2, 2, 2, 2]);
    mockEmbedContent.mockResolvedValueOnce({
      embeddings: [{ values: matchedFloat768 }],
    });
    // Gemini confirms the message is clean despite the semantic hint
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        riskScore: 5,
        verdict: "ALLOW",
        explanationVi: "Tin nhắn phối hợp công việc bình thường.",
        explanationEn: "Ordinary work coordination message.",
        manipulationTacticsVi: [],
        manipulationTacticsEn: [],
        extractedRecipientName: null,
        extractedChatSummaryVi: null,
        extractedChatSummaryEn: null,
        scamCategory: "none",
        reverseQuestionsVi: ["Câu 1?", "Câu 2?", "Câu 3?"],
        reverseQuestionsEn: ["Q1?", "Q2?", "Q3?"],
      }),
    });

    const rawPhone = "0912345678";
    const res = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.91",
        },
        body: JSON.stringify({
          text: `Anh gọi từ số ${rawPhone} nhờ em phối hợp kiểm tra hồ sơ gấp trong buổi chiều hôm nay nhé`,
          locale: "vi",
        }),
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnalyzeApiResponse;

    // (a) embedding call: gemini-embedding-001, 768d, SEMANTIC_SIMILARITY, PII masked
    expect(mockEmbedContent).toHaveBeenCalledTimes(1);
    const embedArg = mockEmbedContent.mock.calls[0]?.[0] as {
      model: string;
      contents: string;
      config: {
        outputDimensionality: number;
        taskType: string;
        abortSignal?: AbortSignal;
      };
    };
    expect(embedArg.model).toBe(SEMANTIC_EMBEDDING_MODEL);
    expect(embedArg.contents).not.toContain(rawPhone);
    expect(embedArg.config.outputDimensionality).toBe(SEMANTIC_EMBEDDING_DIM);
    expect(embedArg.config.taskType).toBe("SEMANTIC_SIMILARITY");
    expect(embedArg.config.abortSignal).toBeDefined();

    // (a) the Gemini prompt carries semanticRagHints inside an intact, single context fence
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    const genArg = mockGenerateContent.mock.calls[0]?.[0] as {
      contents: Array<{ parts: Array<{ text?: string }> }>;
      config: { systemInstruction: string };
    };
    const promptText = genArg.contents[0]?.parts[0]?.text ?? "";
    expect(promptText).toContain("semanticRagHints");
    expect(promptText).toContain("EVAL-01");
    expect(promptText).not.toContain(rawPhone);
    expect(promptText.split("</deterministic_tier1_context>")).toHaveLength(2);
    expect(genArg.config.systemInstruction).toContain(
      "SEMANTIC RAG HINTS (ADVISORY ONLY)"
    );

    // (b) clean ALLOW from Gemini stays ALLOW: semantic hints are not part of the Monotonic Safety Floor
    expect(body.verdict).toBe("ALLOW");
    expect(body.riskScore).toBe(5);
    expect(body.similarScripts).toEqual([]);
    expect(
      body.evidenceBundle.heuristicSignals.some(
        (s) => s.code === "SEMANTIC_SCAM_SCRIPT_MATCH"
      )
    ).toBe(false);
    expect(Number.isInteger(body.latencyBreakdown?.embeddingMs)).toBe(true);

    // (a) persisted evidenceBundle still stores compact 256d int8 vector for Phase 2 clustering
    const persistedArg = vi.mocked(persistScanCaseWithIocs).mock.calls[0]?.[0];
    expect(persistedArg?.evidenceBundle.semanticVector256).toHaveLength(
      COMPACT_VECTOR_DIM
    );
  });

  it("RAG Advisory (v2): returns full similarScripts when Gemini escalates to COOLING_OFF 65", async () => {
    process.env.GEMINI_API_KEY = "fake-embedding-and-analyze-key";

    const matchedFloat768 = makeBasisVector(768, [0, 1, 2, 3], [2, 2, 2, 2]);
    mockEmbedContent.mockResolvedValueOnce({
      embeddings: [{ values: matchedFloat768 }],
    });
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        riskScore: 65,
        verdict: "COOLING_OFF",
        explanationVi: "Kịch bản giống giả danh cơ quan chức năng.",
        explanationEn: "Script resembles authority impersonation.",
        manipulationTacticsVi: ["Mạo danh cơ quan chức năng"],
        manipulationTacticsEn: ["Authority impersonation"],
        extractedRecipientName: null,
        extractedChatSummaryVi: null,
        extractedChatSummaryEn: null,
        scamCategory: "impersonation_police_vneid",
        reverseQuestionsVi: ["Câu 1?", "Câu 2?", "Câu 3?"],
        reverseQuestionsEn: ["Q1?", "Q2?", "Q3?"],
      }),
    });

    const res = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.94",
        },
        body: JSON.stringify({
          text: "Anh là cán bộ phụ trách hồ sơ, em cần phối hợp xác minh tài khoản trong buổi chiều hôm nay nhé",
          locale: "vi",
        }),
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnalyzeApiResponse;

    // (c) Gemini's escalation is kept and the matching scripts are returned to Surface 1
    expect(body.verdict).toBe("COOLING_OFF");
    expect(body.riskScore).toBe(65);
    expect(body.similarScripts?.length).toBeGreaterThanOrEqual(1);
    expect(body.similarScripts?.[0]).toMatchObject({
      id: "EVAL-01",
      group: "impersonation_police_vneid",
    });
    expect(body.similarScripts?.[0]?.similarity).toBeGreaterThan(0.99);
  });

  it("keeps HTTP 200 fail-open on /api/analyze when embedContent throws or times out", async () => {
    process.env.GEMINI_API_KEY = "fake-key-fail-open";

    // 1. Provider error on embedContent
    mockEmbedContent.mockRejectedValueOnce(new Error("503 Embedding Unavailable"));
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        riskScore: 5,
        verdict: "ALLOW",
        explanationVi: "Giao dịch bình thường.",
        explanationEn: "Normal transfer.",
        manipulationTacticsVi: [],
        manipulationTacticsEn: [],
        extractedRecipientName: null,
        extractedChatSummaryVi: null,
        extractedChatSummaryEn: null,
        scamCategory: "none",
        reverseQuestionsVi: ["Câu 1?", "Câu 2?", "Câu 3?"],
        reverseQuestionsEn: ["Q1?", "Q2?", "Q3?"],
      }),
    });

    const errRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.92",
        },
        body: JSON.stringify({
          text: "Mình chuyển 150.000 tiền chia bữa trưa văn phòng ngày hôm nay nhé",
          locale: "vi",
        }),
      })
    );
    expect(errRes.status).toBe(200);
    const errBody = (await errRes.json()) as AnalyzeApiResponse;
    expect(errBody.verdict).toBe("ALLOW");
    expect(errBody.similarScripts).toEqual([]);
    expect(Number.isInteger(errBody.latencyBreakdown?.embeddingMs)).toBe(true);

    // 2. Timeout abort inside matchSemanticScamScript (hanging promise bounded by 30ms timeout)
    mockEmbedContent.mockImplementationOnce(() => new Promise(() => {}));
    const timeoutRes = await matchSemanticScamScript({
      rawText: "Đoạn tin nhắn đủ dài để gọi embedding và kiểm tra cơ chế timeout an toàn",
      apiKey: "fake-key-timeout",
      timeoutMs: 30,
    });
    expect(timeoutRes.matches).toEqual([]);
    expect(timeoutRes.weight).toBe(0);
    expect(timeoutRes.compactVector256).toBeNull();
    expect(timeoutRes.embeddingMs).toBeGreaterThanOrEqual(0);

    // 3. Zero-norm / NaN vector from embedContent fails open with compactVector256 = null
    mockEmbedContent.mockResolvedValueOnce({
      embeddings: [{ values: new Array<number>(768).fill(0) }],
    });
    const zeroVecRes = await matchSemanticScamScript({
      rawText: "Đoạn tin nhắn đủ dài để kiểm tra bộ lọc vector toàn số không",
      apiKey: "fake-key-zero",
    });
    expect(zeroVecRes.matches).toEqual([]);
    expect(zeroVecRes.compactVector256).toBeNull();

    // 4. Active-rule BLOCK short-circuit skips embedContent (0 embedding calls, <50ms path)
    mockEmbedContent.mockReset();
    vi.mocked(getActiveFraudRules).mockResolvedValueOnce([
      {
        id: "88888888-8888-4888-8888-000000000001",
        name: "Block known mule domain",
        status: "active",
        patternType: "domain",
        patternValue: "evil-blocked-shortcircuit.top",
        action: "BLOCK",
      },
    ]);
    const shortCircuitRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.93",
        },
        body: JSON.stringify({
          text: "Truy cập ngay https://evil-blocked-shortcircuit.top/pay để xác nhận hồ sơ hoàn tiền gấp",
          locale: "vi",
        }),
      })
    );
    expect(shortCircuitRes.status).toBe(200);
    const shortCircuitBody = (await shortCircuitRes.json()) as AnalyzeApiResponse;
    expect(shortCircuitBody.verdict).toBe("BLOCK");
    expect(shortCircuitBody.tierUsed).toBe("tier1_short_circuit");
    expect(mockEmbedContent).not.toHaveBeenCalled();
  });
});

describe("Slice 5B — Surface 2 Entity Graph Phase 2 Semantic Clustering", () => {
  it("clusters 2 risky cases with zero shared STK/domain when semanticVector256 cosine >= 0.82 and excludes ALLOW/malformed cases", () => {
    const baseBundle = evaluateTier1Scan({ text: "test" }).evidenceBundle;
    const scriptVecA = makeQuantizedBasis(256, [0, 1, 2, 3]);
    // Slightly perturbed variant with cosine > 0.94 against scriptVecA
    const scriptVecB = makeQuantizedBasis(
      256,
      [0, 1, 2, 3, 4],
      [1, 1, 1, 1, 0.35]
    );
    // Orthogonal script vector (cosine = 0)
    const orthogonalVec = makeQuantizedBasis(256, [50, 51, 52, 53]);
    const zeroVec = new Array<number>(256).fill(0);
    const nanVec = [Number.NaN, ...new Array<number>(255).fill(1)];
    const shortDimVec = makeQuantizedBasis(128, [0, 1, 2, 3]);

    const cases: WorkspaceCaseWithIocs[] = [
      {
        id: "77777777-7777-4777-8777-000000000001",
        maskedInputSummary: "Ca lừa đảo kịch bản mới nạn nhân 1",
        riskScore: 68,
        verdict: "COOLING_OFF",
        fallbackMode: "none",
        evidenceBundle: { ...baseBundle, semanticVector256: scriptVecA },
        status: "escalated",
        createdAt: new Date("2026-12-03T01:00:00Z"),
        iocs: [
          {
            entityType: "bank_account",
            entityKey: computeIocKey("bank_account", "970422:111122223333"),
            entityDisplay: "MB · ****3333",
          },
          {
            entityType: "domain",
            entityKey: computeIocKey("domain", "alpha-scam-1.top"),
            entityDisplay: "alpha-scam-1.top",
          },
        ],
      },
      {
        id: "77777777-7777-4777-8777-000000000002",
        maskedInputSummary: "Ca lừa đảo cùng kịch bản nhưng đổi sạch STK và domain",
        riskScore: 84,
        verdict: "BLOCK",
        fallbackMode: "none",
        evidenceBundle: { ...baseBundle, semanticVector256: scriptVecB },
        status: "open",
        createdAt: new Date("2026-12-03T01:10:00Z"),
        iocs: [
          {
            entityType: "bank_account",
            entityKey: computeIocKey("bank_account", "970407:999988887777"),
            entityDisplay: "TCB · ****7777",
          },
          {
            entityType: "domain",
            entityKey: computeIocKey("domain", "beta-scam-2.xyz"),
            entityDisplay: "beta-scam-2.xyz",
          },
        ],
      },
      {
        id: "77777777-7777-4777-8777-000000000003",
        maskedInputSummary: "Ca ALLOW sạch có vector giống vẫn phải bị loại trừ",
        riskScore: 5,
        verdict: "ALLOW",
        fallbackMode: "none",
        evidenceBundle: { ...baseBundle, semanticVector256: scriptVecA },
        status: "open",
        createdAt: new Date("2026-12-03T01:15:00Z"),
        iocs: [],
      },
      {
        id: "77777777-7777-4777-8777-000000000004",
        maskedInputSummary: "Ca rủi ro khác kịch bản (vector trực giao)",
        riskScore: 70,
        verdict: "COOLING_OFF",
        fallbackMode: "none",
        evidenceBundle: { ...baseBundle, semanticVector256: orthogonalVec },
        status: "open",
        createdAt: new Date("2026-12-03T01:20:00Z"),
        iocs: [],
      },
      {
        id: "77777777-7777-4777-8777-000000000005",
        maskedInputSummary: "Ca vector toàn 0 phải bị bỏ qua",
        riskScore: 70,
        verdict: "COOLING_OFF",
        fallbackMode: "none",
        evidenceBundle: { ...baseBundle, semanticVector256: zeroVec },
        status: "open",
        createdAt: new Date("2026-12-03T01:21:00Z"),
        iocs: [],
      },
      {
        id: "77777777-7777-4777-8777-000000000006",
        maskedInputSummary: "Ca vector NaN phải bị bỏ qua",
        riskScore: 70,
        verdict: "COOLING_OFF",
        fallbackMode: "none",
        evidenceBundle: { ...baseBundle, semanticVector256: nanVec },
        status: "open",
        createdAt: new Date("2026-12-03T01:22:00Z"),
        iocs: [],
      },
      {
        id: "77777777-7777-4777-8777-000000000007",
        maskedInputSummary: "Ca vector sai chiều 128d không ghép cụm 256d",
        riskScore: 70,
        verdict: "COOLING_OFF",
        fallbackMode: "none",
        evidenceBundle: { ...baseBundle, semanticVector256: shortDimVec },
        status: "open",
        createdAt: new Date("2026-12-03T01:23:00Z"),
        iocs: [],
      },
    ];

    const graph = buildFraudEntityGraph(cases);
    // Zero shared IOCs -> IOC BFS campaigns is empty
    expect(graph.hubCount).toBe(0);
    expect(graph.campaigns).toEqual([]);

    // Phase 2 semantic clustering links Case 1 & Case 2 without shared STK/domain
    expect(graph.semanticClusters).toHaveLength(1);
    expect(graph.semanticClusters?.[0]).toMatchObject({
      id: "SEMANTIC-1",
      caseIds: [
        "77777777-7777-4777-8777-000000000001",
        "77777777-7777-4777-8777-000000000002",
      ],
      avgRiskScore: 76,
    });
    expect(graph.semanticClusters?.[0]?.avgSimilarity).toBeGreaterThanOrEqual(
      SEMANTIC_CLUSTER_THRESHOLD
    );
  });
});
