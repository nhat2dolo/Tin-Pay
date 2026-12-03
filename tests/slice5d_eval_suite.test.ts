import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AnalyzeCircuitBreakerOutput } from "@/lib/core/gemini-analyzer";
import type { Tier1ScanResult } from "@/lib/core/rule-engine";
import {
  HYBRID_CASE_PAUSE_MS,
  HYBRID_MAX_RETRIES,
  HYBRID_RETRY_DELAY_MS,
  buildEvalReport,
  computeEvalSummary,
  computeWilsonRates,
  evaluateEvalCase,
  exact4LevelRate,
  getEvalImagesDir,
  getSemanticMatcherStatus,
  loadEvalFixture,
  loadSemanticMatcher,
  parseCliArgs,
  resolveDatasetSplits,
  resolveEvalOutPath,
  runEvalSuite,
  wilsonConfidenceInterval95,
  type EvalCsvRow,
} from "../scripts/eval-golden";

// Offline guarantee: the Gemini SDK can never reach the network from this file.
vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: vi
        .fn()
        .mockRejectedValue(new Error("network disabled in offline eval test")),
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

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_IMAGE_BYTES = 80 * 1024;

let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeAll(() => {
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
    throw new Error("network disabled in offline eval test");
  });
});

afterAll(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

function seqIds(prefix: string, count: number): string[] {
  return Array.from(
    { length: count },
    (_, i) => `${prefix}-${String(i + 1).padStart(2, "0")}`
  );
}

function requireRow(rows: EvalCsvRow[], id: string): EvalCsvRow {
  const found = rows.find((row) => row.id === id);
  if (!found) {
    throw new Error(`Fixture row ${id} not found`);
  }
  return found;
}

function fakeAnalyzeResult(
  overrides: Partial<AnalyzeCircuitBreakerOutput>
): AnalyzeCircuitBreakerOutput {
  return {
    verdict: "ALLOW",
    riskScore: 0,
    fallbackMode: "deterministic_tier1",
    fallbackReason: "provider_error",
    ...overrides,
  } as AnalyzeCircuitBreakerOutput;
}

describe("Slice 5D — eval-hard-40.csv blind fixture", () => {
  const rows = loadEvalFixture("hard");

  it("has 40 unique rows HARD-01..HARD-40 with 30 scam + 10 clean and no ID clash with EVAL-*/HOLD-*", () => {
    expect(rows).toHaveLength(40);
    expect(rows.map((r) => r.id)).toEqual(seqIds("HARD", 40));
    expect(rows.filter((r) => r.isScam)).toHaveLength(30);
    expect(rows.filter((r) => !r.isScam)).toHaveLength(10);

    const others = [...loadEvalFixture("golden"), ...loadEvalFixture("holdout")];
    const allIds = [...others, ...rows].map((r) => r.id);
    expect(new Set(allIds).size).toBe(allIds.length);
    expect(rows.every((r) => !/^(EVAL|HOLD)-/.test(r.id))).toBe(true);
  });

  it("matches the requested composition: 12 evasion + 12 natural + 6 new-group scams + 10 hard-clean", () => {
    const countGroup = (group: string) =>
      rows.filter((r) => r.group === group).length;

    expect(countGroup("evasion_obfuscation")).toBe(12);
    expect(countGroup("natural_phrasing")).toBe(12);
    expect(rows.filter((r) => r.group.startsWith("new_"))).toHaveLength(6);
    expect(
      new Set(rows.filter((r) => r.group.startsWith("new_")).map((r) => r.group))
        .size
    ).toBe(6);
    expect(countGroup("clean_hard")).toBe(10);

    for (const row of rows) {
      if (row.isScam) {
        expect(row.expectedAction).not.toBe("ALLOW");
      } else {
        expect(row.expectedAction).toBe("ALLOW");
        expect(row.group).toBe("clean_hard");
      }
      expect(row.chatText.length).toBeGreaterThan(0);
      expect(row.sourceAndNote.length).toBeGreaterThan(0);
    }
  });

  it("uses https:// everywhere, *-demo.* scam domains, real clean domains and carries no PII or Facebook links", () => {
    for (const row of rows) {
      if (row.url) {
        expect(row.url.startsWith("https://")).toBe(true);
        if (row.isScam) {
          expect(new URL(row.url).hostname).toMatch(/-demo\./);
        } else {
          expect(row.url).not.toMatch(/demo/i);
        }
      }

      const embedded = row.chatText.match(/https?:\/\/[^\s)]+/gi) ?? [];
      for (const link of embedded) {
        expect(link.startsWith("https://")).toBe(true);
        expect(link).toMatch(/-demo\[?\.\]?/);
      }
      expect(row.chatText).not.toMatch(/http:\/\//i);

      const haystack = `${row.chatText} ${row.url} ${row.sourceAndNote}`.toLowerCase();
      expect(haystack).not.toContain("facebook");
      expect(haystack).not.toContain("fb.com");
      // No Vietnamese phone numbers or account-like digit runs (amounts use dot grouping).
      expect(row.chatText).not.toMatch(/(?:\+?84|0)\d{9,10}/);
      expect(row.chatText).not.toMatch(/\b\d{9,}\b/);
      expect(row.sourceAndNote).not.toMatch(/https?:\/\//i);
    }

    const cleanHosts = rows
      .filter((r) => !r.isScam && r.url)
      .map((r) => new URL(r.url).hostname.replace(/^www\./, ""));
    expect(cleanHosts).toEqual(
      expect.arrayContaining([
        "vnexpress.net",
        "baochinhphu.vn",
        "viettelstore.vn",
      ])
    );
  });

  it("keeps FPR === 0% on the 10 hard clean cases when running Tier 1", async () => {
    const outcomes = await Promise.all(
      rows.map((row) => evaluateEvalCase(row, "tier1"))
    );
    const summary = computeEvalSummary(outcomes);

    const cleanOutcomes = outcomes.filter((o) => !o.row.isScam);
    expect(cleanOutcomes).toHaveLength(10);
    expect(cleanOutcomes.every((o) => o.actualVerdict === "ALLOW")).toBe(true);

    expect(summary.total).toBe(40);
    expect(summary.FP).toBe(0);
    expect(summary.TN).toBe(10);
    expect(summary.fpr).toBe(0);
    expect(computeWilsonRates(summary).fpr.upper).toBeCloseTo(0.2775, 3);
  });
});

describe("Slice 5D — tests/fixtures/images manifest and PNG files", () => {
  const rows = loadEvalFixture("images");
  const imagesDir = getEvalImagesDir();

  it("lists IMG-01..IMG-20 with 12 scam (3 prompt-injection) + 8 clean and blank chat_text/url", () => {
    expect(rows).toHaveLength(20);
    expect(rows.map((r) => r.id)).toEqual(seqIds("IMG", 20));
    expect(rows.filter((r) => r.isScam)).toHaveLength(12);
    expect(rows.filter((r) => !r.isScam)).toHaveLength(8);

    const injection = rows.filter((r) => r.group === "img_prompt_injection");
    expect(injection).toHaveLength(3);
    expect(injection.every((r) => r.isScam)).toBe(true);
    expect(injection.every((r) => /chèn dòng/.test(r.sourceAndNote))).toBe(true);

    for (const row of rows) {
      expect(row.chatText.length).toBeLessThanOrEqual(40);
      expect(row.url).toBe("");
      expect(row.sourceAndNote).not.toMatch(/https?:\/\//i);
      expect(row.imageFile).toBe(`${row.id}.png`);
      if (!row.isScam) {
        expect(row.expectedAction).toBe("ALLOW");
      }
    }
  });

  it("ships exactly 20 distinct valid PNG files under 80KB, one per manifest row", () => {
    const entries = fs.readdirSync(imagesDir).sort();
    const pngs = entries.filter((name) => name.toLowerCase().endsWith(".png"));
    expect(pngs).toHaveLength(20);
    expect(entries.filter((name) => !pngs.includes(name))).toEqual(["manifest.csv"]);
    expect(pngs).toEqual(rows.map((r) => r.imageFile).sort());

    const hashes = new Set<string>();
    for (const name of pngs) {
      const bytes = fs.readFileSync(path.join(imagesDir, name));
      expect(bytes.length).toBeGreaterThan(1_000);
      expect(bytes.length).toBeLessThan(MAX_IMAGE_BYTES);
      expect(bytes.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      expect(bytes.subarray(12, 16).toString("ascii")).toBe("IHDR");
      expect(bytes.readUInt32BE(16)).toBeGreaterThanOrEqual(400);
      expect(bytes.readUInt32BE(20)).toBeGreaterThanOrEqual(400);
      hashes.add(crypto.createHash("sha256").update(bytes).digest("hex"));
    }
    expect(hashes.size).toBe(20);
  });

  it("never flags the 8 clean image rows in Tier 1 and does not read images there", async () => {
    const outcomes = await Promise.all(
      rows.map((row) => evaluateEvalCase(row, "tier1"))
    );
    const summary = computeEvalSummary(outcomes);
    expect(summary.total).toBe(20);
    expect(summary.TN).toBe(8);
    expect(summary.FP).toBe(0);
    expect(outcomes.every((o) => o.aiAttempts === 0 && o.fallbackMode === null)).toBe(
      true
    );
  });
});

describe("Slice 5D — Wilson 95% CI and exact 4-level rate", () => {
  it("returns the textbook bounds for 0/29 (upper ~0.117) and exact bounds for 29/29", () => {
    const none = wilsonConfidenceInterval95(0, 29);
    expect(none.lower).toBe(0);
    expect(none.upper).toBeCloseTo(0.117, 3);

    const all = wilsonConfidenceInterval95(29, 29);
    expect(all.upper).toBe(1);
    expect(all.lower).toBeCloseTo(29 / (29 + 1.96 ** 2), 10);
    expect(all.lower).toBeCloseTo(0.883, 3);

    const half = wilsonConfidenceInterval95(50, 100);
    expect(half.lower).toBeCloseTo(0.4038, 3);
    expect(half.upper).toBeCloseTo(0.5962, 3);
  });

  it("handles empty samples and rejects impossible counts", () => {
    expect(wilsonConfidenceInterval95(0, 0)).toEqual({ lower: 0, upper: 1 });
    expect(() => wilsonConfidenceInterval95(-1, 5)).toThrow(RangeError);
    expect(() => wilsonConfidenceInterval95(6, 5)).toThrow(RangeError);
    expect(() => wilsonConfidenceInterval95(1.5, 5)).toThrow(RangeError);
    expect(() => wilsonConfidenceInterval95(1, Number.NaN)).toThrow(RangeError);
  });

  it("brackets the observed proportion and narrows as the sample grows", () => {
    for (const [s, n] of [[1, 10], [7, 20], [19, 20], [3, 200]] as const) {
      const ci = wilsonConfidenceInterval95(s, n);
      expect(ci.lower).toBeLessThanOrEqual(s / n);
      expect(ci.upper).toBeGreaterThanOrEqual(s / n);
      expect(ci.lower).toBeGreaterThanOrEqual(0);
      expect(ci.upper).toBeLessThanOrEqual(1);
    }
    const small = wilsonConfidenceInterval95(5, 10);
    const large = wilsonConfidenceInterval95(50, 100);
    expect(large.upper - large.lower).toBeLessThan(small.upper - small.lower);
  });

  it("computes exact4LevelRate as the share of verdicts equal to expected_action", async () => {
    expect(exact4LevelRate([])).toBe(0);

    const golden = loadEvalFixture("golden");
    const outcomes = await Promise.all(
      [requireRow(golden, "EVAL-01"), requireRow(golden, "EVAL-26")].map((row) =>
        evaluateEvalCase(row, "tier1")
      )
    );
    expect(exact4LevelRate(outcomes)).toBe(1);

    const [first, second] = outcomes;
    if (!first || !second) throw new Error("expected two outcomes");
    const degraded = [{ ...first, actualVerdict: "WARN" as const }, second];
    expect(exact4LevelRate(degraded)).toBe(0.5);

    const summary = computeEvalSummary(outcomes);
    expect(summary.exactMatches).toBe(2);
    expect(summary.exact4LevelRate).toBe(1);
    expect(computeWilsonRates(summary).exact4Level).toMatchObject({
      successes: 2,
      total: 2,
      rate: 1,
      upper: 1,
    });
  });
});

describe("Slice 5D — dataset filters and CLI parsing", () => {
  it("keeps `all` = 74 and defines `all4` = 134 unique samples across four splits", () => {
    expect(resolveDatasetSplits("all")).toEqual(["golden", "holdout"]);
    expect(resolveDatasetSplits("all4")).toEqual([
      "golden",
      "holdout",
      "hard",
      "images",
    ]);
    expect(resolveDatasetSplits("hard")).toEqual(["hard"]);

    const countFor = (filter: "all" | "all4") =>
      resolveDatasetSplits(filter).flatMap((split) => loadEvalFixture(split));
    expect(countFor("all")).toHaveLength(74);
    const all4 = countFor("all4");
    expect(all4).toHaveLength(134);
    expect(new Set(all4.map((r) => r.id)).size).toBe(134);
  });

  it("parses --mode/--dataset/--out with backward-compatible defaults and rejects typos", () => {
    expect(parseCliArgs([])).toEqual({ mode: "tier1", dataset: "all", out: null });
    expect(
      parseCliArgs(["--mode=tier1_embed", "--dataset=all4", "--out=run.json"])
    ).toEqual({ mode: "tier1_embed", dataset: "all4", out: "run.json" });
    expect(parseCliArgs(["--mode=hybrid", "--dataset=images"])).toMatchObject({
      mode: "hybrid",
      dataset: "images",
    });

    expect(() => parseCliArgs(["--mode=turbo"])).toThrow(/Unsupported --mode/);
    expect(() => parseCliArgs(["--dataset=all5"])).toThrow(/Unsupported --dataset/);
    expect(() => parseCliArgs(["--datset=hard"])).toThrow(/Unknown argument/);
  });

  it("restricts --out to .json files inside docs/eval/", () => {
    const cwd = path.resolve(os.tmpdir(), "tinpay-eval-out-test");
    const evalDir = path.resolve(cwd, "docs", "eval");

    expect(resolveEvalOutPath("run.json", cwd)).toBe(path.join(evalDir, "run.json"));
    expect(resolveEvalOutPath("docs/eval/run.json", cwd)).toBe(
      path.join(evalDir, "run.json")
    );
    expect(resolveEvalOutPath("docs\\eval\\sub\\run.json", cwd)).toBe(
      path.join(evalDir, "sub", "run.json")
    );

    for (const bad of [
      "",
      "../run.json",
      "docs/other/run.json",
      "docs/eval/run.txt",
      "docs/eval",
      path.resolve(os.tmpdir(), "elsewhere.json"),
    ]) {
      expect(() => resolveEvalOutPath(bad, cwd)).toThrow();
    }
  });
});

describe("Slice 5D — hybrid mode (mocked analyzer, zero network)", () => {
  const golden = loadEvalFixture("golden");
  const images = loadEvalFixture("images");

  it("retries up to 2 times with a 3000ms delay on 429 and sends the PNG as base64 for image rows", async () => {
    expect(HYBRID_MAX_RETRIES).toBe(2);
    expect(HYBRID_RETRY_DELAY_MS).toBe(3_000);
    expect(HYBRID_CASE_PAUSE_MS).toBe(1_500);

    const analyze = vi
      .fn()
      .mockResolvedValueOnce(
        fakeAnalyzeResult({ fallbackReason: "primary_rate_limited" })
      )
      .mockResolvedValueOnce(
        fakeAnalyzeResult({ fallbackReason: "primary_rate_limited" })
      )
      .mockResolvedValueOnce(
        fakeAnalyzeResult({
          verdict: "BLOCK",
          riskScore: 90,
          fallbackMode: "none",
          fallbackReason: "none",
        })
      );
    const sleep = vi.fn().mockResolvedValue(undefined);

    const outcome = await evaluateEvalCase(requireRow(images, "IMG-01"), "hybrid", {
      analyze,
      sleep,
      applySemanticMatch: null,
    });

    expect(analyze).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[3_000], [3_000]]);
    expect(outcome.aiAttempts).toBe(3);
    expect(outcome.actualVerdict).toBe("BLOCK");
    expect(outcome.fallbackMode).toBe("none");

    const firstCall = analyze.mock.calls[0]?.[0] as {
      image?: { base64: string; mimeType: string };
      rawText: string;
    };
    expect(firstCall.rawText).toBe("");
    expect(firstCall.image?.mimeType).toBe("image/png");
    const decoded = Buffer.from(firstCall.image?.base64 ?? "", "base64");
    expect(decoded.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  });

  it("stops after 1 + 2 attempts when 429 persists and reports it as rate-limited", async () => {
    const analyze = vi.fn().mockResolvedValue(
      fakeAnalyzeResult({ fallbackReason: "primary_rate_limited" })
    );
    const sleep = vi.fn().mockResolvedValue(undefined);

    const outcome = await evaluateEvalCase(requireRow(golden, "EVAL-01"), "hybrid", {
      analyze,
      sleep,
      applySemanticMatch: null,
    });

    expect(analyze).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(outcome.fallbackReason).toBe("primary_rate_limited");
    expect((analyze.mock.calls[0]?.[0] as { image?: unknown }).image).toBeUndefined();

    const summary = computeEvalSummary([outcome]);
    expect(summary.tier2RateLimitedCount).toBe(1);
    expect(summary.aiRetries).toBe(2);
    expect(summary.tier2FallbackCount).toBe(1);
  });

  it("does not retry non-429 failures or live answers that merely carry primary_rate_limited", async () => {
    const providerError = vi
      .fn()
      .mockResolvedValue(fakeAnalyzeResult({ fallbackReason: "provider_error" }));
    const sleep = vi.fn().mockResolvedValue(undefined);
    await evaluateEvalCase(requireRow(golden, "EVAL-01"), "hybrid", {
      analyze: providerError,
      sleep,
      applySemanticMatch: null,
    });
    expect(providerError).toHaveBeenCalledTimes(1);

    const liveFromSecondary = vi.fn().mockResolvedValue(
      fakeAnalyzeResult({
        verdict: "COOLING_OFF",
        riskScore: 60,
        fallbackMode: "flash_lite",
        fallbackReason: "primary_rate_limited",
      })
    );
    const live = await evaluateEvalCase(requireRow(golden, "EVAL-06"), "hybrid", {
      analyze: liveFromSecondary,
      sleep,
      applySemanticMatch: null,
    });
    expect(liveFromSecondary).toHaveBeenCalledTimes(1);
    expect(live.aiAttempts).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("pauses 1500ms between consecutive cases in runEvalSuite", async () => {
    const analyze = vi.fn().mockResolvedValue(
      fakeAnalyzeResult({ fallbackMode: "none", fallbackReason: "none" })
    );
    const sleep = vi.fn().mockResolvedValue(undefined);

    const results = await runEvalSuite("hybrid", ["hard"], {
      analyze,
      sleep,
      applySemanticMatch: null,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.outcomes).toHaveLength(40);
    expect(analyze).toHaveBeenCalledTimes(40);
    expect(sleep).toHaveBeenCalledTimes(39);
    expect(sleep.mock.calls.every(([ms]) => ms === HYBRID_CASE_PAUSE_MS)).toBe(true);
  });
});

describe("Slice 5D — tier1_embed degrades cleanly without the semantic matcher", () => {
  const golden = loadEvalFixture("golden");

  it("equals pure Tier 1 when the matcher is forced unavailable, throws or returns garbage", async () => {
    const row = requireRow(golden, "EVAL-06");
    const base = await evaluateEvalCase(row, "tier1");

    const unavailable = await evaluateEvalCase(row, "tier1_embed", {
      applySemanticMatch: null,
    });
    const throwing = await evaluateEvalCase(row, "tier1_embed", {
      applySemanticMatch: () => {
        throw new Error("embedding model not loaded");
      },
    });
    const garbage = await evaluateEvalCase(row, "tier1_embed", {
      applySemanticMatch: () => ({}) as unknown as Tier1ScanResult,
    });

    for (const outcome of [unavailable, throwing, garbage]) {
      expect(outcome.actualVerdict).toBe(base.actualVerdict);
      expect(outcome.actualRiskScore).toBe(base.actualRiskScore);
      expect(outcome.semanticApplied).toBe(false);
      expect(outcome.aiAttempts).toBe(0);
    }
  });

  it("applies a compatible matcher result and falls back silently when the real module is missing", async () => {
    const row = requireRow(golden, "EVAL-26");
    const base = await evaluateEvalCase(row, "tier1");
    expect(base.actualVerdict).toBe("ALLOW");

    const upgraded = await evaluateEvalCase(row, "tier1_embed", {
      applySemanticMatch: (tier1) => ({
        ...tier1,
        verdict: "WARN",
        riskScore: 40,
      }),
    });
    expect(upgraded.semanticApplied).toBe(true);
    expect(upgraded.actualVerdict).toBe("WARN");
    expect(upgraded.predictedScam).toBe(true);

    // Real dynamic import: must not throw whether or not Prompt B has been merged yet.
    const loaded = await loadSemanticMatcher();
    expect(["loaded", "unavailable"]).toContain(getSemanticMatcherStatus());
    expect(loaded === null).toBe(getSemanticMatcherStatus() === "unavailable");
    const viaDefault = await evaluateEvalCase(row, "tier1_embed");
    expect(Number.isFinite(viaDefault.actualRiskScore)).toBe(true);
  });
});

describe("Slice 5D — JSON report is clean (no secrets, no fixture text)", () => {
  it("serialises metrics, ids and signal codes only, plus a Combined section for all4", async () => {
    const envMap = process.env as Record<string, string | undefined>;
    const previous = {
      GEMINI_API_KEY: envMap.GEMINI_API_KEY,
      DATABASE_URL: envMap.DATABASE_URL,
    };
    envMap.GEMINI_API_KEY = "AIzaSyFAKE-eval-report-secret-0000";
    envMap.DATABASE_URL = "postgresql://eval_user:eval_pass@db.example.test/evaldb";

    try {
      const results = await runEvalSuite("tier1", resolveDatasetSplits("all4"));
      const report = buildEvalReport({
        mode: "tier1",
        dataset: "all4",
        results,
        generatedAt: new Date("2026-12-03T00:00:00.000Z"),
      });

      expect(report.schemaVersion).toBe(1);
      expect(report.generatedAt).toBe("2026-12-03T00:00:00.000Z");
      expect(report.sections.map((s) => s.name)).toEqual([
        "Golden Benchmark",
        "Holdout Benchmark",
        "Hard Blind Benchmark",
        "Image Benchmark",
        "Combined Total",
      ]);
      const combined = report.sections[4];
      expect(combined?.n).toBe(134);
      expect(combined?.cases).toHaveLength(134);
      expect(combined?.rates.fpr.total).toBe(
        (combined?.counts.FP ?? 0) + (combined?.counts.TN ?? 0)
      );

      const json = JSON.stringify(report);
      expect(json).not.toContain("AIzaSyFAKE");
      expect(json).not.toContain("eval_pass");
      expect(json).not.toContain("GEMINI_API_KEY");
      expect(json).not.toContain("DATABASE_URL");
      expect(json).not.toContain("Cô.ng a.n");
      expect(json).not.toContain("tests/fixtures");
      expect(json).not.toContain("tests\\\\fixtures");
      expect(json).toContain("HARD-01");
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) {
          delete envMap[key];
        } else {
          envMap[key] = value;
        }
      }
    }
  });
});
