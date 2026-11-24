import { and, eq } from "drizzle-orm";
import type { ActiveFraudRule, ExtractedIoc } from "@/lib/core/rule-engine";
import { getDb, type AppDb } from "@/lib/db/client";
import {
  caseIocs,
  fraudRules,
  historicalTransactions,
  scanCases,
  type CaseStatus,
  type EvidenceBundleJson,
  type FallbackMode,
  type VerdictLevel,
} from "@/lib/db/schema";
import { buildSeedDataset } from "@/lib/db/seed-data";

export interface PersistScanCaseParams {
  maskedInputSummary: string;
  riskScore: number;
  verdict: VerdictLevel;
  fallbackMode: FallbackMode;
  evidenceBundle: EvidenceBundleJson;
  iocs: ExtractedIoc[];
  status?: CaseStatus;
}

export interface PersistScanCaseResult {
  caseId: string;
  status: CaseStatus;
  createdAt: Date;
}

export type EscalateScanCaseResult =
  | { outcome: "not_found" }
  | { outcome: "already_resolved"; caseId: string; status: "resolved" }
  | {
      outcome: "escalated";
      caseId: string;
      status: "escalated";
      alreadyEscalated: boolean;
      verdict: VerdictLevel;
      riskScore: number;
      createdAt: Date;
    };

/**
 * Queries live active fraud rules directly from PostgreSQL on every evaluation.
 * Never caches active rules in server RAM (ADR-002 Constraint #3).
 */
export async function getActiveFraudRules(
  db: AppDb = getDb()
): Promise<ActiveFraudRule[]> {
  const rows = await db
    .select({
      id: fraudRules.id,
      name: fraudRules.name,
      status: fraudRules.status,
      patternType: fraudRules.patternType,
      patternValue: fraudRules.patternValue,
      action: fraudRules.action,
    })
    .from(fraudRules)
    .where(eq(fraudRules.status, "active"));

  return rows;
}

/**
 * Persists a PII-masked scan case and its normalized IOCs without interactive transactions
 * so both Neon HTTP and node-postgres execute identically.
 */
export async function persistScanCaseWithIocs(
  params: PersistScanCaseParams,
  db: AppDb = getDb()
): Promise<PersistScanCaseResult> {
  const insertedRows = await db
    .insert(scanCases)
    .values({
      maskedInputSummary: params.maskedInputSummary,
      riskScore: params.riskScore,
      verdict: params.verdict,
      fallbackMode: params.fallbackMode,
      evidenceBundle: params.evidenceBundle,
      status: params.status ?? "open",
    })
    .returning();

  const inserted = insertedRows[0];
  if (!inserted) {
    throw new Error("Failed to insert scan case");
  }

  if (params.iocs.length > 0) {
    await db
      .insert(caseIocs)
      .values(
        params.iocs.map((ioc) => ({
          caseId: inserted.id,
          entityType: ioc.entityType,
          entityKey: ioc.entityKey,
          entityDisplay: ioc.entityDisplay,
        }))
      )
      .onConflictDoNothing();
  }

  return {
    caseId: inserted.id,
    status: inserted.status,
    createdAt: inserted.createdAt,
  };
}

/**
 * Transitions an open scan case to `escalated` for Surface 2 Fraud Ops review.
 * Idempotent when already `escalated`; refuses to reopen `resolved` cases.
 */
export async function escalateScanCase(
  caseId: string,
  db: AppDb = getDb()
): Promise<EscalateScanCaseResult> {
  const existingRows = await db
    .select({
      id: scanCases.id,
      status: scanCases.status,
      verdict: scanCases.verdict,
      riskScore: scanCases.riskScore,
      createdAt: scanCases.createdAt,
    })
    .from(scanCases)
    .where(eq(scanCases.id, caseId))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    return { outcome: "not_found" };
  }

  if (existing.status === "resolved") {
    return {
      outcome: "already_resolved",
      caseId: existing.id,
      status: "resolved",
    };
  }

  if (existing.status === "escalated") {
    return {
      outcome: "escalated",
      caseId: existing.id,
      status: "escalated",
      alreadyEscalated: true,
      verdict: existing.verdict,
      riskScore: existing.riskScore,
      createdAt: existing.createdAt,
    };
  }

  const updatedRows = await db
    .update(scanCases)
    .set({ status: "escalated" })
    .where(and(eq(scanCases.id, caseId), eq(scanCases.status, "open")))
    .returning();

  const updated = updatedRows[0];
  if (updated) {
    return {
      outcome: "escalated",
      caseId: updated.id,
      status: "escalated",
      alreadyEscalated: false,
      verdict: updated.verdict,
      riskScore: updated.riskScore,
      createdAt: updated.createdAt,
    };
  }

  const afterRaceRows = await db
    .select({
      id: scanCases.id,
      status: scanCases.status,
      verdict: scanCases.verdict,
      riskScore: scanCases.riskScore,
      createdAt: scanCases.createdAt,
    })
    .from(scanCases)
    .where(eq(scanCases.id, caseId))
    .limit(1);

  const afterRace = afterRaceRows[0];
  if (!afterRace) {
    return { outcome: "not_found" };
  }
  if (afterRace.status === "resolved") {
    return {
      outcome: "already_resolved",
      caseId: afterRace.id,
      status: "resolved",
    };
  }
  return {
    outcome: "escalated",
    caseId: afterRace.id,
    status: "escalated",
    alreadyEscalated: true,
    verdict: afterRace.verdict,
    riskScore: afterRace.riskScore,
    createdAt: afterRace.createdAt,
  };
}

/**
 * Idempotently seeds anonymized historical transactions and initial fraud rules.
 */
export async function seedDatabaseIdempotent(
  options?: { secret?: string; nodeEnv?: string },
  db: AppDb = getDb()
): Promise<{ transactionsSeeded: number; rulesSeeded: number }> {
  const dataset = buildSeedDataset(options);

  if (dataset.transactions.length > 0) {
    await db
      .insert(historicalTransactions)
      .values(
        dataset.transactions.map((tx) => ({
          txRef: tx.txRef,
          isScam: tx.isScam,
          category: tx.category,
          amountVnd: tx.amountVnd,
          bankBin: tx.bankBin,
          accountKeyHmac: tx.accountKeyHmac,
          accountDisplayMasked: tx.accountDisplayMasked,
          domain: tx.domain,
          rawSignals: tx.rawSignals,
        }))
      )
      .onConflictDoNothing({ target: historicalTransactions.txRef });
  }

  if (dataset.rules.length > 0) {
    await db
      .insert(fraudRules)
      .values(
        dataset.rules.map((rule) => ({
          id: rule.id,
          name: rule.name,
          status: rule.status,
          patternType: rule.patternType,
          patternValue: rule.patternValue,
          action: rule.action,
        }))
      )
      .onConflictDoNothing({ target: fraudRules.id });
  }

  return {
    transactionsSeeded: dataset.transactions.length,
    rulesSeeded: dataset.rules.length,
  };
}
