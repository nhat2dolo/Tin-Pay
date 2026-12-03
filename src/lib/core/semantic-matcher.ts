import { GoogleGenAI } from "@google/genai";
import { maskPiiText } from "@/lib/core/prompt-guard";
import rawScamCorpus from "@/lib/core/scam-corpus.json";
import { getServerEnv } from "@/lib/env";

export const SEMANTIC_EMBEDDING_MODEL = "gemini-embedding-001";
export const SEMANTIC_EMBEDDING_DIM = 768;
export const COMPACT_VECTOR_DIM = 256;
export const DEFAULT_EMBEDDING_TIMEOUT_MS = 2_000;
export const MIN_SEMANTIC_TEXT_LENGTH = 25;
/**
 * Calibrated 2026-12-03 on the 29 clean rows of eval-golden-40 + eval-holdout-34 ONLY (never eval-hard-40):
 * clean cosine min 0.7654 / p95 0.8975 / max 0.8978. Rule: ceil2(max(0.84, p95 + 0.02)) = 0.92,
 * capped at 0.90 so near-verbatim scripts can still match. Ceiling = min(0.98, floor + 0.07).
 */
export const SEMANTIC_SIMILARITY_FLOOR = 0.90;
export const SEMANTIC_SIMILARITY_CEILING = 0.97;
export const MAX_SEMANTIC_WEIGHT = 55;

export interface ScamCorpusEntry {
  id: string;
  group: string;
  titleSnippet: string;
  vecInt8: number[];
}

export interface ScamCorpusFile {
  version: number;
  model: string;
  dim: number;
  entries: ScamCorpusEntry[];
}

export interface SimilarScamScript {
  id: string;
  group: string;
  snippet: string;
  similarity: number;
}

export interface SemanticMatchResult {
  matches: SimilarScamScript[];
  maxSimilarity: number;
  weight: number;
  compactVector256: number[] | null;
  embeddingMs: number;
}

export interface MatchSemanticScamScriptParams {
  rawText?: string;
  apiKey?: string;
  timeoutMs?: number;
  corpus?: readonly ScamCorpusEntry[];
  topK?: number;
  excludeId?: string;
}

const DEFAULT_CORPUS_ENTRIES: readonly ScamCorpusEntry[] = Array.isArray(
  (rawScamCorpus as Partial<ScamCorpusFile> | null)?.entries
)
  ? ((rawScamCorpus as ScamCorpusFile).entries ?? [])
  : [];

export function getDefaultScamCorpus(): readonly ScamCorpusEntry[] {
  return DEFAULT_CORPUS_ENTRIES;
}

/**
 * Returns true iff the vector is non-empty, all-finite, and has positive L2 norm.
 */
function hasFiniteNonZeroNorm(vec: readonly number[]): boolean {
  if (vec.length === 0) {
    return false;
  }
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const val = vec[i];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return false;
    }
    normSq += val * val;
  }
  return normSq > 0 && Number.isFinite(normSq);
}

/**
 * Normalizes a numeric vector to unit L2 length. Returns a zero vector when empty or degenerate.
 */
export function normalizeL2Vector(vec: readonly number[]): number[] {
  if (vec.length === 0) {
    return [];
  }

  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const val = vec[i] ?? 0;
    if (!Number.isFinite(val)) {
      return new Array<number>(vec.length).fill(0);
    }
    normSq += val * val;
  }

  if (normSq <= 0 || !Number.isFinite(normSq)) {
    return new Array<number>(vec.length).fill(0);
  }

  const norm = Math.sqrt(normSq);
  return vec.map((val) => val / norm);
}

/**
 * L2-normalizes a float vector and quantizes each dimension to symmetric int8 (`[-127, 127]`).
 */
export function quantizeL2VectorToInt8(vec: readonly number[]): number[] {
  if (vec.length === 0) {
    return [];
  }

  const unit = normalizeL2Vector(vec);
  return unit.map((val) => {
    const clamped = Math.max(-1, Math.min(1, val));
    const q = Math.max(-127, Math.min(127, Math.round(clamped * 127)));
    return q === 0 ? 0 : q;
  });
}

/**
 * Computes cosine similarity between a float query vector (expected L2-normalized) and a quantized int8 vector.
 */
export function cosineSimilarityInt8(
  queryFloatL2: readonly number[],
  entryInt8: readonly number[]
): number {
  const len = queryFloatL2.length;
  if (len === 0 || len !== entryInt8.length) {
    return 0;
  }

  let dot = 0;
  let queryNormSq = 0;
  let entryNormSq = 0;

  for (let i = 0; i < len; i += 1) {
    const q = queryFloatL2[i] ?? 0;
    const e = entryInt8[i] ?? 0;
    if (!Number.isFinite(q) || !Number.isFinite(e)) {
      return 0;
    }
    dot += q * e;
    queryNormSq += q * q;
    entryNormSq += e * e;
  }

  if (queryNormSq <= 0 || entryNormSq <= 0) {
    return 0;
  }

  const sim = dot / (Math.sqrt(queryNormSq) * Math.sqrt(entryNormSq));
  if (!Number.isFinite(sim)) {
    return 0;
  }
  return Math.max(-1, Math.min(1, sim));
}

/**
 * Computes cosine similarity between two quantized int8 vectors (e.g. 256-dim case embeddings).
 */
export function cosineSimilarityInt8Pair(
  vecA: readonly number[],
  vecB: readonly number[]
): number {
  return cosineSimilarityInt8(vecA, vecB);
}

/**
 * Maps cosine similarity into Tier 1 Noisy-OR weight `[0..55]`:
 * `0` for `sim <= SEMANTIC_SIMILARITY_FLOOR`, linear ramp up to `55` for `sim >= SEMANTIC_SIMILARITY_CEILING`.
 */
export function computeSemanticMatchWeight(similarity: number): number {
  if (!Number.isFinite(similarity) || similarity <= SEMANTIC_SIMILARITY_FLOOR) {
    return 0;
  }
  const ratio =
    (similarity - SEMANTIC_SIMILARITY_FLOOR) /
    (SEMANTIC_SIMILARITY_CEILING - SEMANTIC_SIMILARITY_FLOOR);
  const clamped = Math.max(0, Math.min(1, ratio));
  return Math.round(clamped * MAX_SEMANTIC_WEIGHT);
}

/**
 * Ranks corpus scam scripts by cosine similarity against a 768-dim float L2 query vector.
 * Supports `excludeId` for clean leave-one-out evaluation.
 */
export function rankSimilarScamScripts(
  queryFloatL2: readonly number[],
  corpus: readonly ScamCorpusEntry[],
  options?: { excludeId?: string; topK?: number }
): SimilarScamScript[] {
  const topK = options?.topK ?? 3;
  if (topK <= 0 || queryFloatL2.length === 0 || corpus.length === 0) {
    return [];
  }

  const excludeId = options?.excludeId;
  const scored: Array<{ rawSim: number; item: SimilarScamScript }> = [];

  for (const entry of corpus) {
    if (excludeId && entry.id === excludeId) {
      continue;
    }
    if (entry.vecInt8.length !== queryFloatL2.length) {
      continue;
    }
    const rawSim = cosineSimilarityInt8(queryFloatL2, entry.vecInt8);
    scored.push({
      rawSim,
      item: {
        id: entry.id,
        group: entry.group,
        snippet: entry.titleSnippet,
        similarity: Math.round(rawSim * 10_000) / 10_000,
      },
    });
  }

  scored.sort((a, b) => {
    if (b.rawSim !== a.rawSim) {
      return b.rawSim - a.rawSim;
    }
    return a.item.id.localeCompare(b.item.id);
  });

  return scored.slice(0, topK).map((entry) => entry.item);
}

function emptySemanticResult(embeddingMs = 0): SemanticMatchResult {
  return {
    matches: [],
    maxSimilarity: 0,
    weight: 0,
    compactVector256: null,
    embeddingMs,
  };
}

/**
 * Online fail-open semantic matcher calling `gemini-embedding-001` (768d, `SEMANTIC_SIMILARITY`)
 * with bounded `AbortController` timeout (`2_000ms` default). Never throws; always returns cleanly.
 */
export async function matchSemanticScamScript(
  params: MatchSemanticScamScriptParams
): Promise<SemanticMatchResult> {
  const maskedText = params.rawText
    ? maskPiiText(params.rawText).replace(/\s+/g, " ").trim()
    : "";

  if (maskedText.length < MIN_SEMANTIC_TEXT_LENGTH) {
    return emptySemanticResult(0);
  }

  const corpus = params.corpus ?? DEFAULT_CORPUS_ENTRIES;
  if (corpus.length === 0) {
    return emptySemanticResult(0);
  }

  const resolvedApiKey = (
    params.apiKey ?? getServerEnv().GEMINI_API_KEY
  )?.trim();
  if (!resolvedApiKey) {
    return emptySemanticResult(0);
  }

  const timeoutMs =
    params.timeoutMs !== undefined &&
    Number.isFinite(params.timeoutMs) &&
    params.timeoutMs > 0
      ? params.timeoutMs
      : DEFAULT_EMBEDDING_TIMEOUT_MS;

  const startedAt = performance.now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      const err = new Error("Embedding request timed out");
      err.name = "AbortError";
      reject(err);
    }, timeoutMs);
  });

  try {
    const ai = new GoogleGenAI({ apiKey: resolvedApiKey });
    if (typeof ai.models?.embedContent !== "function") {
      return emptySemanticResult(
        Math.max(0, Math.round(performance.now() - startedAt))
      );
    }

    const embedPromise = ai.models.embedContent({
      model: SEMANTIC_EMBEDDING_MODEL,
      contents: maskedText.slice(0, 4_000),
      config: {
        outputDimensionality: SEMANTIC_EMBEDDING_DIM,
        taskType: "SEMANTIC_SIMILARITY",
        abortSignal: controller.signal,
      },
    });
    // Prevent unhandled rejection if timeout wins the race before embedPromise settles.
    embedPromise.catch(() => {});

    const response = await Promise.race([embedPromise, timeoutPromise]);
    const rawValues = response.embeddings?.[0]?.values;
    if (
      !Array.isArray(rawValues) ||
      rawValues.length !== SEMANTIC_EMBEDDING_DIM ||
      !hasFiniteNonZeroNorm(rawValues)
    ) {
      return emptySemanticResult(
        Math.max(0, Math.round(performance.now() - startedAt))
      );
    }

    const queryFloatL2 = normalizeL2Vector(rawValues);
    const matches = rankSimilarScamScripts(queryFloatL2, corpus, {
      excludeId: params.excludeId,
      topK: params.topK ?? 3,
    });
    const maxSimilarity = matches[0]?.similarity ?? 0;
    const weight = computeSemanticMatchWeight(maxSimilarity);
    const prefix256 = rawValues.slice(0, COMPACT_VECTOR_DIM);
    const compactVector256 = hasFiniteNonZeroNorm(prefix256)
      ? quantizeL2VectorToInt8(prefix256)
      : null;
    const embeddingMs = Math.max(0, Math.round(performance.now() - startedAt));

    return {
      matches,
      maxSimilarity,
      weight,
      compactVector256,
      embeddingMs,
    };
  } catch {
    return emptySemanticResult(
      Math.max(0, Math.round(performance.now() - startedAt))
    );
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
