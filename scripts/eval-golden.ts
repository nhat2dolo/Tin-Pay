import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeWithGeminiCircuitBreaker,
  type AnalyzeCircuitBreakerOutput,
  type AnalyzeCircuitBreakerParams,
  type FallbackReason,
  type SemanticRagScript,
} from "@/lib/core/gemini-analyzer";
import { maskPiiText } from "@/lib/core/prompt-guard";
import {
  applyIocReputation,
  applySemanticMatch,
  evaluateTier1Scan,
  type Tier1ScanResult,
} from "@/lib/core/rule-engine";
import {
  matchSemanticScamScript,
  SEMANTIC_SIMILARITY_FLOOR,
} from "@/lib/core/semantic-matcher";
import { buildVietQrPayload } from "@/lib/core/vietqr";
import type { FallbackMode, VerdictLevel } from "@/lib/db/schema";

export type EvalMode = "tier1" | "tier1_embed" | "hybrid";
export type EvalSplitName = "golden" | "holdout" | "hard" | "images";
export type EvalDatasetFilter = EvalSplitName | "all" | "all4";

export const EVAL_MODES: readonly EvalMode[] = ["tier1", "tier1_embed", "hybrid"];
export const EVAL_DATASET_FILTERS: readonly EvalDatasetFilter[] = [
  "golden",
  "holdout",
  "hard",
  "images",
  "all",
  "all4",
];

/** Pause between cases in hybrid mode to stay below the Gemini free-tier request rate. */
export const HYBRID_CASE_PAUSE_MS = 1_500;
/** Extra attempts after a 429-style Tier 2 failure in hybrid mode. */
export const HYBRID_MAX_RETRIES = 2;
export const HYBRID_RETRY_DELAY_MS = 3_000;

export interface EvalCsvRow {
  id: string;
  group: string;
  isScam: boolean;
  expectedAction: VerdictLevel;
  chatText: string;
  url: string;
  amount: number | undefined;
  qrAmount: number | undefined;
  sourceAndNote: string;
  dataset: EvalSplitName;
  /** Only set for the `images` dataset: PNG file name inside `tests/fixtures/images/`. */
  imageFile?: string;
}

export interface EvalCaseOutcome {
  row: EvalCsvRow;
  tier1: Tier1ScanResult;
  actualVerdict: VerdictLevel;
  actualRiskScore: number;
  predictedScam: boolean;
  fallbackMode: FallbackMode | null;
  fallbackReason: FallbackReason | null;
  /** Number of Gemini calls made for this case (1 + retries); 0 outside hybrid mode. */
  aiAttempts: number;
  /** True when the optional semantic matcher produced a usable Tier 1 result for this case. */
  semanticApplied: boolean;
  /** Hybrid only: number of semantic RAG hints (above the similarity floor) passed to Gemini. */
  ragHintCount: number;
  /** Hybrid only: top cosine similarity returned by retrieval (even below the floor), else null. */
  ragTopSimilarity: number | null;
  /** Tier 1 (+ optional semantic matcher) latency. */
  tier1Ms: number;
  /** Latency of the last Gemini call (retries and pauses excluded). */
  aiMs: number | null;
}

export interface GroupStat {
  group: string;
  total: number;
  scam: number;
  flaggedScam: number;
  falsePositives: number;
  exact: number;
}

export interface ConfusionCounts {
  TP: number;
  FP: number;
  TN: number;
  FN: number;
  precision: number;
  recall: number;
  fpr: number;
  f1: number;
  total: number;
  /** Cases whose actual verdict equals the expected 4-level action. */
  exactMatches: number;
  exact4LevelRate: number;
  tier2LiveCount: number;
  tier2FallbackCount: number;
  /** Cases that still ended on a 429-style fallback after all retries. */
  tier2RateLimitedCount: number;
  aiRetries: number;
  actionMatrix: Record<VerdictLevel, Record<VerdictLevel, number>>;
  byGroup: GroupStat[];
  p50Tier1Ms: number;
  p95Tier1Ms: number;
  p50AiMs: number | null;
  p95AiMs: number | null;
  misclassified: EvalCaseOutcome[];
}

export interface RateWithCi {
  successes: number;
  total: number;
  rate: number;
  lower: number;
  upper: number;
}

export interface WilsonRates {
  recall: RateWithCi;
  precision: RateWithCi;
  fpr: RateWithCi;
  exact4Level: RateWithCi;
}

const VERDICTS: readonly VerdictLevel[] = ["ALLOW", "WARN", "COOLING_OFF", "BLOCK"];

const BASE_HEADERS = [
  "id",
  "group",
  "is_scam",
  "expected_action",
  "chat_text",
  "url",
  "amount",
  "qr_amount",
  "source_and_note",
] as const;

const IMAGE_HEADERS = [
  "id",
  "group",
  "is_scam",
  "expected_action",
  "image_file",
  "chat_text",
  "url",
  "amount",
  "qr_amount",
  "source_and_note",
] as const;

const FIXTURE_FILES: Record<EvalSplitName, readonly string[]> = {
  golden: ["eval-golden-40.csv"],
  holdout: ["eval-holdout-34.csv"],
  hard: ["eval-hard-40.csv"],
  images: ["images", "manifest.csv"],
};

const SPLIT_LABELS: Record<EvalSplitName, string> = {
  golden: "Golden Benchmark",
  holdout: "Holdout Benchmark",
  hard: "Hard Blind Benchmark",
  images: "Image Benchmark",
};

const SAFE_IMAGE_FILE = /^[A-Za-z0-9_.-]+\.png$/;

export function parseCsvRecords(content: string): string[][] {
  const cleaned = content.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned.charAt(i);
    const next = i + 1 < cleaned.length ? cleaned.charAt(i + 1) : "";

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (next === "\n") {
        i += 1;
      }
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

export function parseVndAmount(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const normalized = trimmed.replace(/\./g, "").replace(/,/g, "");
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Invalid VND amount in fixture: "${raw}"`);
  }
  return num;
}

function parseVerdict(raw: string, rowId: string): VerdictLevel {
  const trimmed = raw.trim() as VerdictLevel;
  if (!VERDICTS.includes(trimmed)) {
    throw new Error(`Invalid expected_action "${raw}" on row ${rowId}`);
  }
  return trimmed;
}

export function parseEvalCsv(content: string, dataset: EvalSplitName): EvalCsvRow[] {
  const records = parseCsvRecords(content);
  if (records.length < 2) {
    throw new Error(`Eval fixture ${dataset} has no data rows`);
  }

  const expectedHeaders: readonly string[] =
    dataset === "images" ? IMAGE_HEADERS : BASE_HEADERS;
  const headerRow = records[0] ?? [];
  for (let idx = 0; idx < expectedHeaders.length; idx += 1) {
    const actualHeader = (headerRow[idx] ?? "").trim();
    if (actualHeader !== expectedHeaders[idx]) {
      throw new Error(
        `Unexpected header column ${idx} in ${dataset}: got "${actualHeader}", expected "${expectedHeaders[idx]}"`
      );
    }
  }

  return records.slice(1).map((cols, rowIdx) => {
    if (cols.length < expectedHeaders.length) {
      throw new Error(
        `Row ${rowIdx + 2} in ${dataset} has only ${cols.length} columns (expected ${expectedHeaders.length})`
      );
    }
    const cell = (name: string): string => cols[expectedHeaders.indexOf(name)] ?? "";

    const id = cell("id").trim();
    const group = cell("group").trim();
    const isScamRaw = cell("is_scam").trim().toUpperCase();
    if (isScamRaw !== "TRUE" && isScamRaw !== "FALSE") {
      throw new Error(`Invalid is_scam "${isScamRaw}" on row ${id}`);
    }

    let imageFile: string | undefined;
    if (dataset === "images") {
      imageFile = cell("image_file").trim();
      if (!SAFE_IMAGE_FILE.test(imageFile)) {
        throw new Error(`Invalid image_file "${imageFile}" on row ${id}`);
      }
    }

    return {
      id,
      group,
      isScam: isScamRaw === "TRUE",
      expectedAction: parseVerdict(cell("expected_action"), id),
      chatText: cell("chat_text").trim(),
      url: cell("url").trim(),
      amount: parseVndAmount(cell("amount")),
      qrAmount: parseVndAmount(cell("qr_amount")),
      sourceAndNote: cell("source_and_note").trim(),
      dataset,
      ...(imageFile !== undefined ? { imageFile } : {}),
    };
  });
}

export function loadEvalFixture(dataset: EvalSplitName): EvalCsvRow[] {
  const filePath = path.resolve(
    process.cwd(),
    "tests",
    "fixtures",
    ...FIXTURE_FILES[dataset]
  );
  const raw = fs.readFileSync(filePath, "utf8");
  return parseEvalCsv(raw, dataset);
}

/** Absolute directory holding the synthetic PNG fixtures. */
export function getEvalImagesDir(): string {
  return path.resolve(process.cwd(), "tests", "fixtures", "images");
}

export function loadEvalImageBase64(row: EvalCsvRow): {
  base64: string;
  mimeType: "image/png";
} | null {
  if (!row.imageFile || !SAFE_IMAGE_FILE.test(row.imageFile)) {
    return null;
  }
  const filePath = path.join(getEvalImagesDir(), row.imageFile);
  return {
    base64: fs.readFileSync(filePath).toString("base64"),
    mimeType: "image/png",
  };
}

export function resolveDatasetSplits(filter: EvalDatasetFilter): EvalSplitName[] {
  switch (filter) {
    case "all":
      return ["golden", "holdout"];
    case "all4":
      return ["golden", "holdout", "hard", "images"];
    default:
      return [filter];
  }
}

export function synthesizeVietQrForRow(row: EvalCsvRow): string | undefined {
  if (row.qrAmount === undefined || row.qrAmount <= 0) {
    return undefined;
  }
  return buildVietQrPayload({
    bin: "970422",
    accountNumber: "012345678901",
    amountVnd: row.qrAmount,
    isDynamic: false,
  });
}

/* ------------------------------------------------------------------ */
/* Optional semantic matcher (Prompt B branch). Absent => pure Tier 1. */
/* ------------------------------------------------------------------ */

export const TIER1_EMBED_CASE_PAUSE_MS = 350;

export interface SemanticMatchInput {
  caseId?: string;
  text: string;
  urls: string[];
  amountVnd: number | undefined;
  locale: "vi" | "en";
}

/**
 * Contract bridging the eval harness to `@/lib/core/semantic-matcher` + `applySemanticMatch`.
 */
export type ApplySemanticMatchFn = (
  tier1: Tier1ScanResult,
  input: SemanticMatchInput
) => Tier1ScanResult | Promise<Tier1ScanResult>;

export type SemanticMatcherStatus = "unloaded" | "loaded" | "unavailable";

export interface RetrievedSimilarScripts {
  hints: SemanticRagScript[];
  topSimilarity: number | null;
}

/** Hybrid-mode retrieval contract: RAG hints for Gemini, never merged into Tier 1. */
export type RetrieveSimilarScriptsFn = (input: {
  caseId?: string;
  text: string;
}) => Promise<RetrievedSimilarScripts>;

/**
 * Mirrors `/api/analyze` (v2 RAG Advisory): embeds the masked text, keeps up to 3 matches above
 * `SEMANTIC_SIMILARITY_FLOOR` (leave-one-out via `excludeId`) and masks every snippet.
 */
export async function retrieveSimilarScriptsForEval(input: {
  caseId?: string;
  text: string;
}): Promise<RetrievedSimilarScripts> {
  const result = await matchSemanticScamScript({
    rawText: input.text,
    excludeId: input.caseId,
  });
  const hints = result.matches
    .filter((item) => item.similarity > SEMANTIC_SIMILARITY_FLOOR)
    .slice(0, 3)
    .map((item) => ({
      id: item.id,
      group: item.group,
      snippet: maskPiiText(item.snippet),
      similarity: item.similarity,
    }));
  return {
    hints,
    topSimilarity: result.matches.length > 0 ? result.maxSimilarity : null,
  };
}

let semanticMatcherFn: ApplySemanticMatchFn | null = null;
let semanticMatcherStatus: SemanticMatcherStatus = "unloaded";

export function getSemanticMatcherStatus(): SemanticMatcherStatus {
  return semanticMatcherStatus;
}

/**
 * Loads the semantic scam-script matcher adapter backed by `matchSemanticScamScript`
 * (with leave-one-out `excludeId`) and `applySemanticMatch`. Result is cached per process.
 */
export async function loadSemanticMatcher(): Promise<ApplySemanticMatchFn | null> {
  if (semanticMatcherStatus !== "unloaded") {
    return semanticMatcherFn;
  }
  if (typeof matchSemanticScamScript === "function" && typeof applySemanticMatch === "function") {
    semanticMatcherFn = async (tier1, input) => {
      const result = await matchSemanticScamScript({
        rawText: input.text,
        excludeId: input.caseId,
      });
      return applySemanticMatch(tier1, result);
    };
    semanticMatcherStatus = "loaded";
  } else {
    semanticMatcherFn = null;
    semanticMatcherStatus = "unavailable";
  }
  return semanticMatcherFn;
}

function isTier1ResultLike(value: unknown): value is Tier1ScanResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.verdict === "string" &&
    VERDICTS.includes(record.verdict as VerdictLevel) &&
    typeof record.riskScore === "number" &&
    Number.isFinite(record.riskScore) &&
    typeof record.evidenceBundle === "object" &&
    record.evidenceBundle !== null
  );
}

/* ------------------------------------------------------------------ */
/* Case evaluation                                                     */
/* ------------------------------------------------------------------ */

export interface EvalDeps {
  /** Override the Gemini circuit breaker (used by offline tests). */
  analyze?: (params: AnalyzeCircuitBreakerParams) => Promise<AnalyzeCircuitBreakerOutput>;
  /** Override sleeping (used by offline tests). */
  sleep?: (ms: number) => Promise<void>;
  /** `undefined` => try the real module; `null` => force "unavailable". */
  applySemanticMatch?: ApplySemanticMatchFn | null;
  /**
   * Hybrid-mode RAG retrieval override. `undefined` => real retrieval unless `applySemanticMatch`
   * is `null` (offline tests); `null` => no retrieval.
   */
  retrieveSimilarScripts?: RetrieveSimilarScriptsFn | null;
  maxRetries?: number;
  retryDelayMs?: number;
}

const RATE_LIMITED_REASONS: ReadonlySet<string> = new Set([
  "primary_rate_limited",
  "fallback_rate_limited",
]);

/**
 * A call is retried only when Tier 2 produced no live answer (deterministic fallback) and the
 * reason is a 429. A live answer from the secondary model keeps `primary_rate_limited` as its
 * reason, so it must not trigger another request.
 */
function shouldRetryTier2(result: AnalyzeCircuitBreakerOutput): boolean {
  return (
    result.fallbackMode === "deterministic_tier1" &&
    RATE_LIMITED_REASONS.has(result.fallbackReason)
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function evaluateEvalCase(
  row: EvalCsvRow,
  mode: EvalMode,
  deps: EvalDeps = {}
): Promise<EvalCaseOutcome> {
  const rawQrPayload = synthesizeVietQrForRow(row);
  const urls = row.url ? [row.url] : undefined;

  const t0 = performance.now();
  // `applyIocReputation(tier1, [])` is the identity; it keeps this pipeline aligned with /api/analyze
  // without injecting any history, so the benchmark stays pure.
  let tier1 = applyIocReputation(
    evaluateTier1Scan({
      rawQrPayload,
      text: row.chatText,
      urls,
      amountVnd: row.amount,
      activeRules: [],
      locale: "vi",
    }),
    []
  );

  let semanticApplied = false;
  let ragHintCount = 0;
  let ragTopSimilarity: number | null = null;
  let similarScripts: SemanticRagScript[] = [];
  if (mode === "tier1_embed") {
    // Standalone embedding layer: fused into Tier 1 via applySemanticMatch (no Gemini).
    const matcher =
      deps.applySemanticMatch !== undefined
        ? deps.applySemanticMatch
        : await loadSemanticMatcher();
    if (matcher) {
      try {
        const candidate = await matcher(tier1, {
          caseId: row.id,
          text: row.chatText,
          urls: urls ?? [],
          amountVnd: row.amount,
          locale: "vi",
        });
        if (isTier1ResultLike(candidate)) {
          tier1 = candidate;
          semanticApplied = true;
        }
      } catch {
        // A failing matcher must never break the benchmark: keep the pure Tier 1 result.
      }
    }
  } else if (mode === "hybrid" && row.chatText.trim().length > 0) {
    // v2 RAG Advisory (same as /api/analyze): hints go to Gemini, Tier 1 floor stays deterministic.
    const retrieve =
      deps.retrieveSimilarScripts !== undefined
        ? deps.retrieveSimilarScripts
        : deps.applySemanticMatch === null
          ? null
          : (await loadSemanticMatcher())
            ? retrieveSimilarScriptsForEval
            : null;
    if (retrieve) {
      try {
        const retrieved = await retrieve({ caseId: row.id, text: row.chatText });
        similarScripts = Array.isArray(retrieved.hints) ? retrieved.hints.slice(0, 3) : [];
        ragHintCount = similarScripts.length;
        ragTopSimilarity =
          typeof retrieved.topSimilarity === "number" &&
          Number.isFinite(retrieved.topSimilarity)
            ? retrieved.topSimilarity
            : null;
        semanticApplied = true;
      } catch {
        // Retrieval failure must never break the benchmark: Gemini runs without hints.
        similarScripts = [];
      }
    }
  }
  const tier1Ms = performance.now() - t0;

  let actualVerdict: VerdictLevel = tier1.verdict;
  let actualRiskScore = tier1.riskScore;
  let fallbackMode: FallbackMode | null = null;
  let fallbackReason: FallbackReason | null = null;
  let aiMs: number | null = null;
  let aiAttempts = 0;

  if (mode === "hybrid") {
    const analyze = deps.analyze ?? analyzeWithGeminiCircuitBreaker;
    const sleepFn = deps.sleep ?? sleep;
    const maxRetries = deps.maxRetries ?? HYBRID_MAX_RETRIES;
    const retryDelayMs = deps.retryDelayMs ?? HYBRID_RETRY_DELAY_MS;
    const image = loadEvalImageBase64(row) ?? undefined;

    let hybrid: AnalyzeCircuitBreakerOutput;
    for (;;) {
      aiAttempts += 1;
      const a0 = performance.now();
      hybrid = await analyze({
        tier1,
        rawText: row.chatText,
        amountVnd: row.amount,
        image,
        locale: "vi",
        similarScripts,
      });
      aiMs = performance.now() - a0;
      if (!shouldRetryTier2(hybrid) || aiAttempts > maxRetries) {
        break;
      }
      await sleepFn(retryDelayMs);
    }

    actualVerdict = hybrid.verdict;
    actualRiskScore = hybrid.riskScore;
    fallbackMode = hybrid.fallbackMode;
    fallbackReason = hybrid.fallbackReason;
  }

  return {
    row,
    tier1,
    actualVerdict,
    actualRiskScore,
    predictedScam: actualVerdict !== "ALLOW",
    fallbackMode,
    fallbackReason,
    aiAttempts,
    semanticApplied,
    ragHintCount,
    ragTopSimilarity,
    tier1Ms,
    aiMs,
  };
}

export interface EvalSplitResult {
  split: EvalSplitName;
  rows: EvalCsvRow[];
  outcomes: EvalCaseOutcome[];
}

/** Runs every row of the requested splits sequentially (paced in hybrid mode). */
export async function runEvalSuite(
  mode: EvalMode,
  splits: readonly EvalSplitName[],
  deps: EvalDeps = {},
  onProgress?: (done: number, total: number, outcome: EvalCaseOutcome) => void
): Promise<EvalSplitResult[]> {
  const loaded = splits.map((split) => ({ split, rows: loadEvalFixture(split) }));
  const total = loaded.reduce((sum, item) => sum + item.rows.length, 0);
  const sleepFn = deps.sleep ?? sleep;
  const results: EvalSplitResult[] = [];
  let done = 0;

  for (const item of loaded) {
    const outcomes: EvalCaseOutcome[] = [];
    for (const row of item.rows) {
      const outcome = await evaluateEvalCase(row, mode, deps);
      outcomes.push(outcome);
      done += 1;
      onProgress?.(done, total, outcome);
      if (mode === "hybrid" && done < total) {
        await sleepFn(HYBRID_CASE_PAUSE_MS);
      } else if (
        mode === "tier1_embed" &&
        done < total &&
        Boolean(process.env.GEMINI_API_KEY?.trim())
      ) {
        await sleepFn(TIER1_EMBED_CASE_PAUSE_MS);
      }
    }
    results.push({ split: item.split, rows: item.rows, outcomes });
  }

  return results;
}

/* ------------------------------------------------------------------ */
/* Statistics                                                          */
/* ------------------------------------------------------------------ */

const WILSON_Z_95 = 1.96;

/**
 * Wilson score interval (95%) for a binomial proportion. Boundaries are exact:
 * `lower = 0` when `successes = 0` and `upper = 1` when `successes = total`.
 */
export function wilsonConfidenceInterval95(
  successes: number,
  total: number
): { lower: number; upper: number } {
  if (
    !Number.isInteger(successes) ||
    !Number.isInteger(total) ||
    total < 0 ||
    successes < 0 ||
    successes > total
  ) {
    throw new RangeError(
      `Invalid Wilson input: successes=${successes}, total=${total}`
    );
  }
  if (total === 0) {
    return { lower: 0, upper: 1 };
  }

  const z2 = WILSON_Z_95 * WILSON_Z_95;
  const p = successes / total;
  const denominator = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denominator;
  const margin =
    (WILSON_Z_95 * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) /
    denominator;

  return {
    lower: successes === 0 ? 0 : Math.max(0, center - margin),
    upper: successes === total ? 1 : Math.min(1, center + margin),
  };
}

/** Share of cases where the predicted 4-level verdict equals `expected_action` exactly. */
export function exact4LevelRate(outcomes: readonly EvalCaseOutcome[]): number {
  if (outcomes.length === 0) {
    return 0;
  }
  const exact = outcomes.filter(
    (item) => item.actualVerdict === item.row.expectedAction
  ).length;
  return exact / outcomes.length;
}

function buildRate(successes: number, total: number): RateWithCi {
  const interval = wilsonConfidenceInterval95(successes, total);
  return {
    successes,
    total,
    rate: total > 0 ? successes / total : 0,
    lower: interval.lower,
    upper: interval.upper,
  };
}

export function computeWilsonRates(summary: ConfusionCounts): WilsonRates {
  return {
    recall: buildRate(summary.TP, summary.TP + summary.FN),
    precision: buildRate(summary.TP, summary.TP + summary.FP),
    fpr: buildRate(summary.FP, summary.FP + summary.TN),
    exact4Level: buildRate(summary.exactMatches, summary.total),
  };
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[index] ?? 0;
}

function emptyMatrix(): Record<VerdictLevel, Record<VerdictLevel, number>> {
  return {
    ALLOW: { ALLOW: 0, WARN: 0, COOLING_OFF: 0, BLOCK: 0 },
    WARN: { ALLOW: 0, WARN: 0, COOLING_OFF: 0, BLOCK: 0 },
    COOLING_OFF: { ALLOW: 0, WARN: 0, COOLING_OFF: 0, BLOCK: 0 },
    BLOCK: { ALLOW: 0, WARN: 0, COOLING_OFF: 0, BLOCK: 0 },
  };
}

export function computeEvalSummary(outcomes: EvalCaseOutcome[]): ConfusionCounts {
  let TP = 0;
  let FP = 0;
  let TN = 0;
  let FN = 0;
  let exactMatches = 0;
  let tier2LiveCount = 0;
  let tier2FallbackCount = 0;
  let tier2RateLimitedCount = 0;
  let aiRetries = 0;
  const matrix = emptyMatrix();
  const tier1Latencies: number[] = [];
  const aiLatencies: number[] = [];
  const misclassified: EvalCaseOutcome[] = [];
  const groups = new Map<string, GroupStat>();

  for (const outcome of outcomes) {
    tier1Latencies.push(outcome.tier1Ms);
    if (outcome.aiMs !== null) {
      aiLatencies.push(outcome.aiMs);
    }
    aiRetries += Math.max(0, outcome.aiAttempts - 1);
    if (outcome.fallbackMode !== null) {
      if (outcome.fallbackMode === "deterministic_tier1") {
        tier2FallbackCount += 1;
        if (
          outcome.fallbackReason !== null &&
          RATE_LIMITED_REASONS.has(outcome.fallbackReason)
        ) {
          tier2RateLimitedCount += 1;
        }
      } else {
        tier2LiveCount += 1;
      }
    }

    const isExact = outcome.actualVerdict === outcome.row.expectedAction;
    if (isExact) {
      exactMatches += 1;
    }
    matrix[outcome.row.expectedAction][outcome.actualVerdict] += 1;

    const group = groups.get(outcome.row.group) ?? {
      group: outcome.row.group,
      total: 0,
      scam: 0,
      flaggedScam: 0,
      falsePositives: 0,
      exact: 0,
    };
    group.total += 1;
    if (isExact) group.exact += 1;
    if (outcome.row.isScam) {
      group.scam += 1;
      if (outcome.predictedScam) group.flaggedScam += 1;
    } else if (outcome.predictedScam) {
      group.falsePositives += 1;
    }
    groups.set(outcome.row.group, group);

    if (outcome.row.isScam && outcome.predictedScam) {
      TP += 1;
    } else if (!outcome.row.isScam && outcome.predictedScam) {
      FP += 1;
      misclassified.push(outcome);
    } else if (!outcome.row.isScam && !outcome.predictedScam) {
      TN += 1;
    } else {
      FN += 1;
      misclassified.push(outcome);
    }
  }

  const precision = TP + FP > 0 ? TP / (TP + FP) : 0;
  const recall = TP + FN > 0 ? TP / (TP + FN) : 0;
  const fpr = FP + TN > 0 ? FP / (FP + TN) : 0;
  const f1 =
    precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    TP,
    FP,
    TN,
    FN,
    precision,
    recall,
    fpr,
    f1,
    total: outcomes.length,
    exactMatches,
    exact4LevelRate: outcomes.length > 0 ? exactMatches / outcomes.length : 0,
    tier2LiveCount,
    tier2FallbackCount,
    tier2RateLimitedCount,
    aiRetries,
    actionMatrix: matrix,
    byGroup: Array.from(groups.values()),
    p50Tier1Ms: percentile(tier1Latencies, 50),
    p95Tier1Ms: percentile(tier1Latencies, 95),
    p50AiMs: aiLatencies.length > 0 ? percentile(aiLatencies, 50) : null,
    p95AiMs: aiLatencies.length > 0 ? percentile(aiLatencies, 95) : null,
    misclassified,
  };
}

/* ------------------------------------------------------------------ */
/* Reporting                                                           */
/* ------------------------------------------------------------------ */

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatRateLine(label: string, rate: RateWithCi): string {
  if (rate.total === 0) {
    return `  ${label.padEnd(14)} n/a (0 cases)\n`;
  }
  const counts = `${rate.successes}/${rate.total}`.padStart(7);
  return `  ${label.padEnd(14)} ${counts} = ${pct(rate.rate).padStart(6)}  [95% CI ${pct(rate.lower).padStart(6)} - ${pct(rate.upper).padStart(6)}]\n`;
}

function formatSummary(
  title: string,
  summary: ConfusionCounts,
  mode: EvalMode,
  options: { showGroups?: boolean; note?: string } = {}
): void {
  process.stdout.write(`\n=== ${title} (n=${summary.total}) ===\n`);
  process.stdout.write(
    `TP=${summary.TP} | FP=${summary.FP} | TN=${summary.TN} | FN=${summary.FN}\n`
  );
  process.stdout.write(
    `Precision=${pct(summary.precision)} | Recall=${pct(summary.recall)} | FPR=${pct(summary.fpr)} | F1=${pct(summary.f1)} | Exact4Level=${pct(summary.exact4LevelRate)}\n`
  );

  const rates = computeWilsonRates(summary);
  process.stdout.write("Wilson 95% CI:\n");
  process.stdout.write(formatRateLine("Recall", rates.recall));
  process.stdout.write(formatRateLine("Precision", rates.precision));
  process.stdout.write(formatRateLine("FPR", rates.fpr));
  process.stdout.write(formatRateLine("Exact 4-level", rates.exact4Level));

  if (mode === "hybrid") {
    process.stdout.write(
      `Tier 2 Hybrid: live=${summary.tier2LiveCount} | fallback=${summary.tier2FallbackCount} | rateLimitedAfterRetries=${summary.tier2RateLimitedCount} | retries=${summary.aiRetries}\n`
    );
  }
  const aiLatencyText =
    summary.p50AiMs !== null && summary.p95AiMs !== null
      ? ` | aiMs p50=${summary.p50AiMs.toFixed(1)}ms p95=${summary.p95AiMs.toFixed(1)}ms`
      : "";
  process.stdout.write(
    `Latency tier1Ms p50=${summary.p50Tier1Ms.toFixed(2)}ms p95=${summary.p95Tier1Ms.toFixed(2)}ms${aiLatencyText}\n`
  );

  process.stdout.write("4-Level Confusion Matrix (row=expected, col=actual):\n");
  process.stdout.write(
    `${"Expected \\ Actual".padEnd(16)} ${VERDICTS.map((v) => v.padStart(11)).join(" ")}\n`
  );
  for (const expected of VERDICTS) {
    const rowCounts = VERDICTS.map((actual) =>
      String(summary.actionMatrix[expected][actual]).padStart(11)
    ).join(" ");
    process.stdout.write(`${expected.padEnd(16)} ${rowCounts}\n`);
  }

  if (options.showGroups) {
    process.stdout.write("By group (flagged = predicted != ALLOW):\n");
    for (const group of summary.byGroup) {
      const detail =
        group.scam > 0
          ? `scam flagged ${group.flaggedScam}/${group.scam}`
          : `false positives ${group.falsePositives}/${group.total}`;
      process.stdout.write(
        `  ${group.group.padEnd(30)} n=${String(group.total).padStart(2)} | ${detail.padEnd(22)} | exact ${group.exact}/${group.total}\n`
      );
    }
  }

  if (options.note) {
    process.stdout.write(`Note: ${options.note}\n`);
  }

  if (summary.misclassified.length === 0) {
    process.stdout.write("Misclassified (FP/FN): None\n");
  } else {
    process.stdout.write(
      `Misclassified (FP/FN): ${summary.misclassified.length}\n`
    );
    for (const item of summary.misclassified) {
      const tag = item.row.isScam ? "FN" : "FP";
      process.stdout.write(
        `  - [${tag}] ${item.row.id} (${item.row.group}): expected=${item.row.expectedAction}, actual=${item.actualVerdict} (score=${item.actualRiskScore})\n`
      );
    }
  }
}

function collectSignalCodes(tier1: Tier1ScanResult): string[] {
  const codes = new Set<string>();
  for (const signal of tier1.evidenceBundle.heuristicSignals) {
    codes.add(signal.code);
  }
  for (const url of tier1.evidenceBundle.urls) {
    for (const code of url.signals) {
      codes.add(code);
    }
  }
  return Array.from(codes);
}

export interface EvalReportSection {
  name: string;
  n: number;
  counts: {
    TP: number;
    FP: number;
    TN: number;
    FN: number;
    exactMatches: number;
  };
  rates: WilsonRates;
  f1: number;
  actionMatrix: Record<VerdictLevel, Record<VerdictLevel, number>>;
  byGroup: GroupStat[];
  latency: {
    p50Tier1Ms: number;
    p95Tier1Ms: number;
    p50AiMs: number | null;
    p95AiMs: number | null;
  };
  tier2: {
    live: number;
    fallback: number;
    rateLimitedAfterRetries: number;
    retries: number;
  };
  cases: Array<{
    id: string;
    group: string;
    isScam: boolean;
    expectedAction: VerdictLevel;
    actualVerdict: VerdictLevel;
    riskScore: number;
    signals: string[];
    fallbackMode: FallbackMode | null;
    fallbackReason: FallbackReason | null;
    aiAttempts: number;
    semanticApplied: boolean;
    ragHintCount: number;
    ragTopSimilarity: number | null;
    tier1Ms: number;
    aiMs: number | null;
  }>;
}

export interface EvalReport {
  schemaVersion: 1;
  generatedAt: string;
  mode: EvalMode;
  dataset: EvalDatasetFilter;
  semanticMatcher: SemanticMatcherStatus;
  sections: EvalReportSection[];
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function buildReportSection(
  name: string,
  outcomes: EvalCaseOutcome[]
): EvalReportSection {
  const summary = computeEvalSummary(outcomes);
  return {
    name,
    n: summary.total,
    counts: {
      TP: summary.TP,
      FP: summary.FP,
      TN: summary.TN,
      FN: summary.FN,
      exactMatches: summary.exactMatches,
    },
    rates: computeWilsonRates(summary),
    f1: summary.f1,
    actionMatrix: summary.actionMatrix,
    byGroup: summary.byGroup,
    latency: {
      p50Tier1Ms: round3(summary.p50Tier1Ms),
      p95Tier1Ms: round3(summary.p95Tier1Ms),
      p50AiMs: summary.p50AiMs === null ? null : round3(summary.p50AiMs),
      p95AiMs: summary.p95AiMs === null ? null : round3(summary.p95AiMs),
    },
    tier2: {
      live: summary.tier2LiveCount,
      fallback: summary.tier2FallbackCount,
      rateLimitedAfterRetries: summary.tier2RateLimitedCount,
      retries: summary.aiRetries,
    },
    cases: outcomes.map((item) => ({
      id: item.row.id,
      group: item.row.group,
      isScam: item.row.isScam,
      expectedAction: item.row.expectedAction,
      actualVerdict: item.actualVerdict,
      riskScore: item.actualRiskScore,
      signals: collectSignalCodes(item.tier1),
      fallbackMode: item.fallbackMode,
      fallbackReason: item.fallbackReason,
      aiAttempts: item.aiAttempts,
      semanticApplied: item.semanticApplied,
      ragHintCount: item.ragHintCount,
      ragTopSimilarity:
        item.ragTopSimilarity === null ? null : Math.round(item.ragTopSimilarity * 10_000) / 10_000,
      tier1Ms: round3(item.tier1Ms),
      aiMs: item.aiMs === null ? null : round3(item.aiMs),
    })),
  };
}

/**
 * Builds the JSON written by `--out`. It only contains benchmark ids, verdicts, signal codes and
 * metrics: never fixture text, environment variables, API keys or file paths.
 */
export function buildEvalReport(params: {
  mode: EvalMode;
  dataset: EvalDatasetFilter;
  results: readonly EvalSplitResult[];
  generatedAt?: Date;
}): EvalReport {
  const sections = params.results.map((result) =>
    buildReportSection(SPLIT_LABELS[result.split], result.outcomes)
  );
  if (params.dataset === "all" || params.dataset === "all4") {
    sections.push(
      buildReportSection(
        "Combined Total",
        params.results.flatMap((result) => result.outcomes)
      )
    );
  }
  return {
    schemaVersion: 1,
    generatedAt: (params.generatedAt ?? new Date()).toISOString(),
    mode: params.mode,
    dataset: params.dataset,
    semanticMatcher: getSemanticMatcherStatus(),
    sections,
  };
}

/**
 * Restricts `--out` to a `.json` file inside `docs/eval/`. A bare file name is placed in that folder.
 */
export function resolveEvalOutPath(outArg: string, cwd: string = process.cwd()): string {
  const trimmed = outArg.trim();
  if (!trimmed) {
    throw new Error("--out requires a file path");
  }
  const evalDir = path.resolve(cwd, "docs", "eval");
  const normalized = trimmed.replace(/\\/g, "/");
  const candidate = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : normalized.startsWith("docs/")
      ? path.resolve(cwd, normalized)
      : path.resolve(evalDir, trimmed);

  const relative = path.relative(evalDir, candidate);
  if (
    relative === "" ||
    relative.startsWith("..") ||
    path.isAbsolute(relative) ||
    path.extname(candidate).toLowerCase() !== ".json"
  ) {
    throw new Error(`--out must be a .json file inside docs/eval/ (got "${outArg}")`);
  }
  return candidate;
}

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

export function parseCliArgs(argv: string[]): {
  mode: EvalMode;
  dataset: EvalDatasetFilter;
  out: string | null;
} {
  let mode: EvalMode = "tier1";
  let dataset: EvalDatasetFilter = "all";
  let out: string | null = null;

  for (const arg of argv) {
    if (arg.startsWith("--mode=")) {
      const value = arg.slice("--mode=".length);
      if ((EVAL_MODES as readonly string[]).includes(value)) {
        mode = value as EvalMode;
      } else {
        throw new Error(
          `Unsupported --mode="${value}" (use ${EVAL_MODES.join(", ")})`
        );
      }
    } else if (arg.startsWith("--dataset=")) {
      const value = arg.slice("--dataset=".length);
      if ((EVAL_DATASET_FILTERS as readonly string[]).includes(value)) {
        dataset = value as EvalDatasetFilter;
      } else {
        throw new Error(
          `Unsupported --dataset="${value}" (use ${EVAL_DATASET_FILTERS.join(", ")})`
        );
      }
    } else if (arg.startsWith("--out=")) {
      out = arg.slice("--out=".length);
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown argument "${arg}"`);
    }
  }

  return { mode, dataset, out };
}

async function runCli(): Promise<void> {
  const { mode, dataset, out } = parseCliArgs(process.argv.slice(2));
  // Fail fast on a bad --out before spending time (or Gemini quota) on the run.
  const outPath = out === null ? null : resolveEvalOutPath(out);

  process.stdout.write(
    `Tin Pay Eval Harness | mode=${mode} | dataset=${dataset}\n`
  );
  if ((mode === "hybrid" || mode === "tier1_embed") && !process.env.GEMINI_API_KEY?.trim()) {
    process.stderr.write(
      `[warn] GEMINI_API_KEY is unset; ${mode === "hybrid" ? "Tier 2 calls" : "semantic embeddings"} will fall back to deterministic Tier 1. Pass --env-file=.env (e.g., .\\node_modules\\.bin\\tsx.cmd --env-file=.env scripts/eval-golden.ts --mode=${mode})\n`
    );
  }

  const splits = resolveDatasetSplits(dataset);
  const results = await runEvalSuite(
    mode,
    splits,
    {},
    mode === "hybrid" || mode === "tier1_embed"
      ? (done, total, outcome) => {
          process.stderr.write(
            `[${done}/${total}] ${outcome.row.id} -> ${outcome.actualVerdict}${outcome.aiAttempts > 1 ? ` (attempts=${outcome.aiAttempts})` : ""}\n`
          );
        }
      : undefined
  );

  for (const result of results) {
    const isImages = result.split === "images";
    formatSummary(
      `${SPLIT_LABELS[result.split]} (${result.rows.length})`,
      computeEvalSummary(result.outcomes),
      mode,
      {
        showGroups: result.split === "hard" || isImages,
        note:
          isImages && mode !== "hybrid"
            ? "Image rows carry no chat_text/url, and Tier 1 has no OCR, so it predicts ALLOW for them by construction. Run --mode=hybrid to measure Tier 2 OCR."
            : undefined,
      }
    );
  }
  if (dataset === "all" || dataset === "all4") {
    const combined = results.flatMap((result) => result.outcomes);
    formatSummary(`Combined Total (${combined.length})`, computeEvalSummary(combined), mode);
  }
  if (mode !== "tier1") {
    process.stdout.write(
      `\nSemantic matcher: ${getSemanticMatcherStatus()}${getSemanticMatcherStatus() === "unavailable" ? " (module missing or incompatible; results equal pure Tier 1)" : ""}\n`
    );
  }

  if (outPath) {
    const report = buildEvalReport({ mode, dataset, results });
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    process.stdout.write(`\nReport written to ${path.relative(process.cwd(), outPath)}\n`);
  }
}

const invokedScript = process.argv[1];
const isDirectEntry =
  typeof invokedScript === "string" &&
  path.resolve(invokedScript).toLowerCase() ===
    fileURLToPath(import.meta.url).toLowerCase();

if (isDirectEntry) {
  void runCli().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Eval harness failed: ${message}\n`);
    process.exitCode = 1;
  });
}
