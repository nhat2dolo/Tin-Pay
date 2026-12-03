import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { maskPiiText } from "@/lib/core/prompt-guard";
import {
  quantizeL2VectorToInt8,
  SEMANTIC_EMBEDDING_DIM,
  SEMANTIC_EMBEDDING_MODEL,
  type ScamCorpusEntry,
  type ScamCorpusFile,
} from "@/lib/core/semantic-matcher";
import { loadEvalFixture, type EvalCsvRow } from "./eval-golden";

const MAX_SNIPPET_CHARS = 120;
const MAX_CORPUS_BYTES = 400 * 1024;
const EMBED_BATCH_SIZE = 15;
const BATCH_PAUSE_MS = 400;

export function buildMaskedSnippet(rawText: string): string {
  const clean = maskPiiText(rawText).replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_SNIPPET_CHARS) {
    return clean;
  }
  return `${clean.slice(0, MAX_SNIPPET_CHARS - 1)}…`;
}

/**
 * Strictly loads ONLY `is_scam=TRUE` rows from `eval-golden-40.csv` and `eval-holdout-34.csv` (45 rows).
 * NEVER reads `eval-hard-40.csv` to keep blind evaluation uncontaminated.
 */
export function loadAllowedScamSeedRows(): EvalCsvRow[] {
  const goldenScams = loadEvalFixture("golden").filter((row) => row.isScam);
  const holdoutScams = loadEvalFixture("holdout").filter((row) => row.isScam);
  return [...goldenScams, ...holdoutScams];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function embedBatchWithRetry(
  ai: GoogleGenAI,
  texts: string[]
): Promise<number[][]> {
  const attempt = async (): Promise<number[][]> => {
    const response = await ai.models.embedContent({
      model: SEMANTIC_EMBEDDING_MODEL,
      contents: texts,
      config: {
        outputDimensionality: SEMANTIC_EMBEDDING_DIM,
        taskType: "SEMANTIC_SIMILARITY",
      },
    });

    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== texts.length) {
      throw new Error(
        `Embedding count mismatch: expected ${texts.length}, got ${embeddings.length}`
      );
    }

    return embeddings.map((item, idx) => {
      const values = item.values;
      if (!Array.isArray(values) || values.length !== SEMANTIC_EMBEDDING_DIM) {
        throw new Error(
          `Invalid embedding vector at batch index ${idx}: expected dim=${SEMANTIC_EMBEDDING_DIM}, got ${values?.length ?? 0}`
        );
      }
      let normSq = 0;
      for (const v of values) {
        if (typeof v !== "number" || !Number.isFinite(v)) {
          throw new Error(
            `Non-finite embedding value at batch index ${idx}`
          );
        }
        normSq += v * v;
      }
      if (normSq <= 0 || !Number.isFinite(normSq)) {
        throw new Error(`Zero-norm embedding vector at batch index ${idx}`);
      }
      return values;
    });
  };

  try {
    return await attempt();
  } catch {
    await sleep(1_500);
    return attempt();
  }
}

export async function runBuildScamEmbeddings(): Promise<{
  outputPath: string;
  entryCount: number;
  byteSize: number;
  mode: "embedded" | "empty_stub";
}> {
  const outputPath = path.resolve(
    process.cwd(),
    "src",
    "lib",
    "core",
    "scam-corpus.json"
  );

  // Never read .env directly; operators pass `--env-file=.env` via CLI when building live corpus.
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    const emptyCorpus: ScamCorpusFile = {
      version: 1,
      model: SEMANTIC_EMBEDDING_MODEL,
      dim: SEMANTIC_EMBEDDING_DIM,
      entries: [],
    };
    const serialized = `${JSON.stringify(emptyCorpus)}\n`;
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, serialized, "utf8");
    const byteSize = Buffer.byteLength(serialized, "utf8");
    process.stdout.write(
      `[build-scam-embeddings] GEMINI_API_KEY not set in current env; wrote empty schema stub (${byteSize} bytes) to ${outputPath}.\n` +
        `[build-scam-embeddings] For Wave 3 real corpus generation, run: npx.cmd tsx --env-file=.env scripts/build-scam-embeddings.ts\n`
    );
    return { outputPath, entryCount: 0, byteSize, mode: "empty_stub" };
  }

  const scamRows = loadAllowedScamSeedRows();
  const ai = new GoogleGenAI({ apiKey });
  const entries: ScamCorpusEntry[] = [];

  for (let start = 0; start < scamRows.length; start += EMBED_BATCH_SIZE) {
    const batch = scamRows.slice(start, start + EMBED_BATCH_SIZE);
    const texts = batch.map((row) =>
      maskPiiText(row.chatText).replace(/\s+/g, " ").trim()
    );
    const vectors = await embedBatchWithRetry(ai, texts);

    for (let idx = 0; idx < batch.length; idx += 1) {
      const row = batch[idx]!;
      const vec = vectors[idx]!;
      entries.push({
        id: row.id,
        group: row.group,
        titleSnippet: buildMaskedSnippet(row.chatText),
        vecInt8: quantizeL2VectorToInt8(vec),
      });
    }

    if (start + EMBED_BATCH_SIZE < scamRows.length) {
      await sleep(BATCH_PAUSE_MS);
    }
  }

  const corpus: ScamCorpusFile = {
    version: 1,
    model: SEMANTIC_EMBEDDING_MODEL,
    dim: SEMANTIC_EMBEDDING_DIM,
    entries,
  };

  // Compact JSON serialization keeps 45 x 768d int8 corpus well below 400KB (~130KB)
  const serialized = `${JSON.stringify(corpus)}\n`;
  const byteSize = Buffer.byteLength(serialized, "utf8");
  if (byteSize > MAX_CORPUS_BYTES) {
    throw new Error(
      `Generated scam-corpus.json (${byteSize} bytes) exceeds ${MAX_CORPUS_BYTES} byte cap`
    );
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, serialized, "utf8");
  process.stdout.write(
    `[build-scam-embeddings] Generated ${entries.length} quantized ${SEMANTIC_EMBEDDING_DIM}d entries (${byteSize} bytes) -> ${outputPath}\n`
  );

  return { outputPath, entryCount: entries.length, byteSize, mode: "embedded" };
}

const invokedScript = process.argv[1];
const isDirectEntry =
  typeof invokedScript === "string" &&
  path.resolve(invokedScript).toLowerCase() ===
    fileURLToPath(import.meta.url).toLowerCase();

if (isDirectEntry) {
  void runBuildScamEmbeddings().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[build-scam-embeddings] Failed: ${message}\n`);
    process.exitCode = 1;
  });
}
