import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeWithGeminiCircuitBreaker } from "@/lib/core/gemini-analyzer";
import { evaluateTier1Scan, type Tier1ScanResult } from "@/lib/core/rule-engine";
import { buildVietQrPayload } from "@/lib/core/vietqr";
import type { FallbackMode, VerdictLevel } from "@/lib/db/schema";

export type EvalMode = "tier1" | "hybrid";
export type EvalDatasetFilter = "golden" | "holdout" | "all";
export type EvalSplitName = "golden" | "holdout";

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
}

export interface EvalCaseOutcome {
  row: EvalCsvRow;
  tier1: Tier1ScanResult;
  actualVerdict: VerdictLevel;
  actualRiskScore: number;
  predictedScam: boolean;
  fallbackMode: FallbackMode | null;
  tier1Ms: number;
  aiMs: number | null;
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
  tier2LiveCount: number;
  tier2FallbackCount: number;
  actionMatrix: Record<VerdictLevel, Record<VerdictLevel, number>>;
  p50Tier1Ms: number;
  p95Tier1Ms: number;
  p50AiMs: number | null;
  p95AiMs: number | null;
  misclassified: EvalCaseOutcome[];
}

const VERDICTS: readonly VerdictLevel[] = ["ALLOW", "WARN", "COOLING_OFF", "BLOCK"];

const EXPECTED_HEADERS = [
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

  const headerRow = records[0] ?? [];
  for (let idx = 0; idx < EXPECTED_HEADERS.length; idx += 1) {
    const actualHeader = (headerRow[idx] ?? "").trim();
    if (actualHeader !== EXPECTED_HEADERS[idx]) {
      throw new Error(
        `Unexpected header column ${idx} in ${dataset}: got "${actualHeader}", expected "${EXPECTED_HEADERS[idx]}"`
      );
    }
  }

  return records.slice(1).map((cols, rowIdx) => {
    if (cols.length < EXPECTED_HEADERS.length) {
      throw new Error(
        `Row ${rowIdx + 2} in ${dataset} has only ${cols.length} columns (expected ${EXPECTED_HEADERS.length})`
      );
    }
    const id = (cols[0] ?? "").trim();
    const group = (cols[1] ?? "").trim();
    const isScamRaw = (cols[2] ?? "").trim().toUpperCase();
    if (isScamRaw !== "TRUE" && isScamRaw !== "FALSE") {
      throw new Error(`Invalid is_scam "${isScamRaw}" on row ${id}`);
    }
    return {
      id,
      group,
      isScam: isScamRaw === "TRUE",
      expectedAction: parseVerdict(cols[3] ?? "", id),
      chatText: (cols[4] ?? "").trim(),
      url: (cols[5] ?? "").trim(),
      amount: parseVndAmount(cols[6] ?? ""),
      qrAmount: parseVndAmount(cols[7] ?? ""),
      sourceAndNote: (cols[8] ?? "").trim(),
      dataset,
    };
  });
}

export function loadEvalFixture(dataset: EvalSplitName): EvalCsvRow[] {
  const fileName =
    dataset === "golden" ? "eval-golden-40.csv" : "eval-holdout-34.csv";
  const filePath = path.resolve(process.cwd(), "tests", "fixtures", fileName);
  const raw = fs.readFileSync(filePath, "utf8");
  return parseEvalCsv(raw, dataset);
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

export async function evaluateEvalCase(
  row: EvalCsvRow,
  mode: EvalMode
): Promise<EvalCaseOutcome> {
  const rawQrPayload = synthesizeVietQrForRow(row);
  const t0 = performance.now();
  const tier1 = evaluateTier1Scan({
    rawQrPayload,
    text: row.chatText,
    urls: row.url ? [row.url] : undefined,
    amountVnd: row.amount,
    activeRules: [],
    locale: "vi",
  });
  const tier1Ms = performance.now() - t0;

  let actualVerdict: VerdictLevel = tier1.verdict;
  let actualRiskScore = tier1.riskScore;
  let fallbackMode: FallbackMode | null = null;
  let aiMs: number | null = null;

  if (mode === "hybrid") {
    const a0 = performance.now();
    const hybrid = await analyzeWithGeminiCircuitBreaker({
      tier1,
      rawText: row.chatText,
      amountVnd: row.amount,
      locale: "vi",
    });
    aiMs = performance.now() - a0;
    actualVerdict = hybrid.verdict;
    actualRiskScore = hybrid.riskScore;
    fallbackMode = hybrid.fallbackMode;
  }

  return {
    row,
    tier1,
    actualVerdict,
    actualRiskScore,
    predictedScam: actualVerdict !== "ALLOW",
    fallbackMode,
    tier1Ms,
    aiMs,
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
  let tier2LiveCount = 0;
  let tier2FallbackCount = 0;
  const matrix = emptyMatrix();
  const tier1Latencies: number[] = [];
  const aiLatencies: number[] = [];
  const misclassified: EvalCaseOutcome[] = [];

  for (const outcome of outcomes) {
    tier1Latencies.push(outcome.tier1Ms);
    if (outcome.aiMs !== null) {
      aiLatencies.push(outcome.aiMs);
    }
    if (outcome.fallbackMode !== null) {
      if (outcome.fallbackMode === "deterministic_tier1") {
        tier2FallbackCount += 1;
      } else {
        tier2LiveCount += 1;
      }
    }

    matrix[outcome.row.expectedAction][outcome.actualVerdict] += 1;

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
    tier2LiveCount,
    tier2FallbackCount,
    actionMatrix: matrix,
    p50Tier1Ms: percentile(tier1Latencies, 50),
    p95Tier1Ms: percentile(tier1Latencies, 95),
    p50AiMs: aiLatencies.length > 0 ? percentile(aiLatencies, 50) : null,
    p95AiMs: aiLatencies.length > 0 ? percentile(aiLatencies, 95) : null,
    misclassified,
  };
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatSummary(
  title: string,
  summary: ConfusionCounts,
  mode: EvalMode
): void {
  process.stdout.write(`\n=== ${title} (n=${summary.total}) ===\n`);
  process.stdout.write(
    `TP=${summary.TP} | FP=${summary.FP} | TN=${summary.TN} | FN=${summary.FN}\n`
  );
  process.stdout.write(
    `Precision=${pct(summary.precision)} | Recall=${pct(summary.recall)} | FPR=${pct(summary.fpr)} | F1=${pct(summary.f1)}\n`
  );
  if (mode === "hybrid") {
    process.stdout.write(
      `Tier 2 Hybrid: live=${summary.tier2LiveCount} | fallback=${summary.tier2FallbackCount}\n`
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

function parseCliArgs(argv: string[]): {
  mode: EvalMode;
  dataset: EvalDatasetFilter;
} {
  let mode: EvalMode = "tier1";
  let dataset: EvalDatasetFilter = "all";

  for (const arg of argv) {
    if (arg.startsWith("--mode=")) {
      const value = arg.slice("--mode=".length);
      if (value === "tier1" || value === "hybrid") {
        mode = value;
      } else {
        throw new Error(`Unsupported --mode="${value}" (use tier1 or hybrid)`);
      }
    } else if (arg.startsWith("--dataset=")) {
      const value = arg.slice("--dataset=".length);
      if (value === "golden" || value === "holdout" || value === "all") {
        dataset = value;
      } else {
        throw new Error(
          `Unsupported --dataset="${value}" (use golden, holdout, or all)`
        );
      }
    }
  }

  return { mode, dataset };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function runCli(): Promise<void> {
  const { mode, dataset } = parseCliArgs(process.argv.slice(2));
  process.stdout.write(
    `Tin Pay Eval Harness | mode=${mode} | dataset=${dataset}\n`
  );
  if (mode === "hybrid" && !process.env.GEMINI_API_KEY?.trim()) {
    process.stderr.write(
      "[warn] GEMINI_API_KEY is unset; Tier 2 calls will use deterministic_tier1 fallback. Pass --env-file=.env (e.g., .\\node_modules\\.bin\\tsx.cmd --env-file=.env scripts/eval-golden.ts --mode=hybrid)\n"
    );
  }

  const goldenRows =
    dataset === "golden" || dataset === "all" ? loadEvalFixture("golden") : [];
  const holdoutRows =
    dataset === "holdout" || dataset === "all"
      ? loadEvalFixture("holdout")
      : [];
  const allRows = [...goldenRows, ...holdoutRows];

  const goldenOutcomes: EvalCaseOutcome[] = [];
  const holdoutOutcomes: EvalCaseOutcome[] = [];

  for (let idx = 0; idx < allRows.length; idx += 1) {
    const row = allRows[idx];
    if (!row) continue;
    const outcome = await evaluateEvalCase(row, mode);
    if (row.dataset === "golden") {
      goldenOutcomes.push(outcome);
    } else {
      holdoutOutcomes.push(outcome);
    }
    if (mode === "hybrid" && idx + 1 < allRows.length) {
      await sleep(1500);
    }
  }

  if (goldenOutcomes.length > 0) {
    formatSummary(
      "Golden Benchmark (40)",
      computeEvalSummary(goldenOutcomes),
      mode
    );
  }
  if (holdoutOutcomes.length > 0) {
    formatSummary(
      "Holdout Benchmark (34)",
      computeEvalSummary(holdoutOutcomes),
      mode
    );
  }
  if (dataset === "all") {
    formatSummary(
      "Combined Total (74)",
      computeEvalSummary([...goldenOutcomes, ...holdoutOutcomes]),
      mode
    );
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
