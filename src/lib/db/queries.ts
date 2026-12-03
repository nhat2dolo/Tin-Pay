import { and, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import type { HistoricalTransactionInput } from "@/lib/core/backtest";
import type {
  WorkspaceCaseWithIocs,
  WorkspaceIocItem,
} from "@/lib/core/entity-graph";
import {
  isEligibleReputationIoc,
  type ActiveFraudRule,
  type ExtractedIoc,
  type HighPrecisionIocType,
  type IocSighting,
} from "@/lib/core/rule-engine";
import {
  isKnownBenignVnDomain,
  isOfficialVnDomain,
} from "@/lib/core/url-forensics";
import { getDb, type AppDb } from "@/lib/db/client";
import {
  caseIocs,
  fraudRules,
  historicalTransactions,
  opsAuditLogs,
  scanCases,
  type BacktestSummaryJson,
  type CaseStatus,
  type EvidenceBundleJson,
  type FallbackMode,
  type FraudRuleRow,
  type OpsAuditEventType,
  type RuleAction,
  type RulePatternType,
  type VerdictLevel,
} from "@/lib/db/schema";
import { buildSeedDataset } from "@/lib/db/seed-data";
import { getServerEnv } from "@/lib/env";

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

export interface WorkspaceSnapshotStats {
  totalCases: number;
  escalatedCount: number;
  openCount: number;
  resolvedCount: number;
  activeRulesCount: number;
  draftRulesCount: number;
  archivedRulesCount: number;
  historicalTxCount: number;
}

export interface WorkspaceSnapshot {
  cases: WorkspaceCaseWithIocs[];
  rules: FraudRuleRow[];
  stats: WorkspaceSnapshotStats;
}

/**
 * Loads Surface 2 Fraud Ops state (top 50 prioritized cases + IOCs, all fraud_rules,
 * and historical corpus count) without server RAM caching or `.transaction()`.
 */
export async function getWorkspaceSnapshot(
  db: AppDb = getDb()
): Promise<WorkspaceSnapshot> {
  const [caseRows, ruleRows, histCountRows] = await Promise.all([
    db
      .select()
      .from(scanCases)
      .orderBy(
        sql`CASE ${scanCases.status} WHEN 'escalated' THEN 0 WHEN 'open' THEN 1 ELSE 2 END`,
        desc(scanCases.createdAt)
      )
      .limit(50),
    db
      .select()
      .from(fraudRules)
      .orderBy(
        sql`CASE ${fraudRules.status} WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END`,
        sql`${fraudRules.approvedAt} DESC NULLS LAST`,
        desc(fraudRules.createdAt)
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(historicalTransactions),
  ]);

  const caseIds = caseRows.map((row) => row.id);
  const iocRows =
    caseIds.length > 0
      ? await db
          .select({
            id: caseIocs.id,
            caseId: caseIocs.caseId,
            entityType: caseIocs.entityType,
            entityKey: caseIocs.entityKey,
            entityDisplay: caseIocs.entityDisplay,
          })
          .from(caseIocs)
          .where(inArray(caseIocs.caseId, caseIds))
      : [];

  const iocsByCaseId = new Map<string, WorkspaceIocItem[]>();
  for (const row of iocRows) {
    const bucket = iocsByCaseId.get(row.caseId);
    const item: WorkspaceIocItem = {
      id: row.id,
      entityType: row.entityType,
      entityKey: row.entityKey,
      entityDisplay: row.entityDisplay,
    };
    if (bucket) {
      bucket.push(item);
    } else {
      iocsByCaseId.set(row.caseId, [item]);
    }
  }

  const cases: WorkspaceCaseWithIocs[] = caseRows.map((row) => ({
    id: row.id,
    maskedInputSummary: row.maskedInputSummary,
    riskScore: row.riskScore,
    verdict: row.verdict,
    fallbackMode: row.fallbackMode,
    evidenceBundle: row.evidenceBundle,
    status: row.status,
    createdAt: row.createdAt,
    iocs: iocsByCaseId.get(row.id) ?? [],
  }));

  let escalatedCount = 0;
  let openCount = 0;
  let resolvedCount = 0;
  for (const c of cases) {
    if (c.status === "escalated") escalatedCount += 1;
    else if (c.status === "open") openCount += 1;
    else resolvedCount += 1;
  }

  let activeRulesCount = 0;
  let draftRulesCount = 0;
  let archivedRulesCount = 0;
  for (const r of ruleRows) {
    if (r.status === "active") activeRulesCount += 1;
    else if (r.status === "draft") draftRulesCount += 1;
    else archivedRulesCount += 1;
  }

  return {
    cases,
    rules: ruleRows,
    stats: {
      totalCases: cases.length,
      escalatedCount,
      openCount,
      resolvedCount,
      activeRulesCount,
      draftRulesCount,
      archivedRulesCount,
      historicalTxCount: Number(histCountRows[0]?.count ?? 0),
    },
  };
}

export async function getScanCaseWithIocsById(
  caseId: string,
  db: AppDb = getDb()
): Promise<WorkspaceCaseWithIocs | null> {
  const rows = await db
    .select()
    .from(scanCases)
    .where(eq(scanCases.id, caseId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const iocRows = await db
    .select({
      id: caseIocs.id,
      entityType: caseIocs.entityType,
      entityKey: caseIocs.entityKey,
      entityDisplay: caseIocs.entityDisplay,
    })
    .from(caseIocs)
    .where(eq(caseIocs.caseId, row.id));

  return {
    id: row.id,
    maskedInputSummary: row.maskedInputSummary,
    riskScore: row.riskScore,
    verdict: row.verdict,
    fallbackMode: row.fallbackMode,
    evidenceBundle: row.evidenceBundle,
    status: row.status,
    createdAt: row.createdAt,
    iocs: iocRows,
  };
}

export async function getHistoricalTransactionsForBacktest(
  db: AppDb = getDb()
): Promise<HistoricalTransactionInput[]> {
  const rows = await db
    .select({
      txRef: historicalTransactions.txRef,
      isScam: historicalTransactions.isScam,
      category: historicalTransactions.category,
      amountVnd: historicalTransactions.amountVnd,
      bankBin: historicalTransactions.bankBin,
      accountKeyHmac: historicalTransactions.accountKeyHmac,
      accountDisplayMasked: historicalTransactions.accountDisplayMasked,
      domain: historicalTransactions.domain,
      rawSignals: historicalTransactions.rawSignals,
    })
    .from(historicalTransactions);

  return rows;
}

export type ApproveFraudRuleResult =
  | { outcome: "not_found" }
  | {
      outcome: "approved";
      rule: FraudRuleRow;
      updatedExisting: boolean;
    };

/**
 * Activates an existing rule by `ruleId` or deduplicates `(patternType, patternValue)`,
 * persisting `status = "active"` directly to Postgres for immediate Surface 1 enforcement.
 */
export async function approveFraudRule(
  params: {
    ruleId?: string;
    name: string;
    patternType: RulePatternType;
    patternValue: string;
    action: RuleAction;
    sourceCaseId?: string | null;
    backtestSummary: BacktestSummaryJson;
    approvedBy: string;
  },
  db: AppDb = getDb()
): Promise<ApproveFraudRuleResult> {
  const now = new Date();

  if (params.ruleId) {
    const updatedRows = await db
      .update(fraudRules)
      .set({
        name: params.name,
        status: "active",
        patternType: params.patternType,
        patternValue: params.patternValue,
        action: params.action,
        backtestSummary: params.backtestSummary,
        approvedBy: params.approvedBy,
        approvedAt: now,
        ...(params.sourceCaseId !== undefined
          ? { sourceCaseId: params.sourceCaseId }
          : {}),
      })
      .where(eq(fraudRules.id, params.ruleId))
      .returning();

    const updated = updatedRows[0];
    if (!updated) return { outcome: "not_found" };
    return { outcome: "approved", rule: updated, updatedExisting: true };
  }

  const existingRows = await db
    .select({ id: fraudRules.id })
    .from(fraudRules)
    .where(
      and(
        eq(fraudRules.patternType, params.patternType),
        eq(fraudRules.patternValue, params.patternValue)
      )
    )
    .limit(1);

  const existing = existingRows[0];
  if (existing) {
    const updatedRows = await db
      .update(fraudRules)
      .set({
        name: params.name,
        status: "active",
        action: params.action,
        backtestSummary: params.backtestSummary,
        approvedBy: params.approvedBy,
        approvedAt: now,
        ...(params.sourceCaseId !== undefined
          ? { sourceCaseId: params.sourceCaseId }
          : {}),
      })
      .where(eq(fraudRules.id, existing.id))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      throw new Error("Failed to activate existing fraud rule");
    }
    return { outcome: "approved", rule: updated, updatedExisting: true };
  }

  const insertedRows = await db
    .insert(fraudRules)
    .values({
      name: params.name,
      status: "active",
      patternType: params.patternType,
      patternValue: params.patternValue,
      action: params.action,
      sourceCaseId: params.sourceCaseId ?? null,
      backtestSummary: params.backtestSummary,
      approvedBy: params.approvedBy,
      approvedAt: now,
    })
    .returning();

  const inserted = insertedRows[0];
  if (!inserted) {
    throw new Error("Failed to insert approved fraud rule");
  }

  return { outcome: "approved", rule: inserted, updatedExisting: false };
}

export type ArchiveFraudRuleResult =
  | { outcome: "not_found" }
  | {
      outcome: "archived";
      ruleId: string;
      status: "archived";
      alreadyArchived: boolean;
    };

export async function archiveFraudRule(
  ruleId: string,
  db: AppDb = getDb()
): Promise<ArchiveFraudRuleResult> {
  const existingRows = await db
    .select({ id: fraudRules.id, status: fraudRules.status })
    .from(fraudRules)
    .where(eq(fraudRules.id, ruleId))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) return { outcome: "not_found" };
  if (existing.status === "archived") {
    return {
      outcome: "archived",
      ruleId: existing.id,
      status: "archived",
      alreadyArchived: true,
    };
  }

  const updatedRows = await db
    .update(fraudRules)
    .set({ status: "archived" })
    .where(eq(fraudRules.id, ruleId))
    .returning();

  const updated = updatedRows[0];
  if (!updated) return { outcome: "not_found" };
  return {
    outcome: "archived",
    ruleId: updated.id,
    status: "archived",
    alreadyArchived: false,
  };
}

export type ResolveScanCaseResult =
  | { outcome: "not_found" }
  | {
      outcome: "resolved";
      caseId: string;
      status: "resolved";
      alreadyResolved: boolean;
    };

export async function resolveScanCase(
  caseId: string,
  db: AppDb = getDb()
): Promise<ResolveScanCaseResult> {
  const existingRows = await db
    .select({ id: scanCases.id, status: scanCases.status })
    .from(scanCases)
    .where(eq(scanCases.id, caseId))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) return { outcome: "not_found" };
  if (existing.status === "resolved") {
    return {
      outcome: "resolved",
      caseId: existing.id,
      status: "resolved",
      alreadyResolved: true,
    };
  }

  const updatedRows = await db
    .update(scanCases)
    .set({ status: "resolved" })
    .where(eq(scanCases.id, caseId))
    .returning();

  const updated = updatedRows[0];
  if (!updated) return { outcome: "not_found" };
  return {
    outcome: "resolved",
    caseId: updated.id,
    status: "resolved",
    alreadyResolved: false,
  };
}

export interface ResolveScanCasesBatchResult {
  resolvedIds: string[];
  resolvedCount: number;
}

/**
 * Atomically resolves up to 20 scan cases in a single SQL UPDATE (Neon HTTP safe, no .transaction()).
 */
export async function resolveScanCasesBatch(
  caseIds: readonly string[],
  db: AppDb = getDb()
): Promise<ResolveScanCasesBatchResult> {
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const rawId of caseIds) {
    if (!seen.has(rawId)) {
      seen.add(rawId);
      uniqueIds.push(rawId);
      if (uniqueIds.length >= 20) break;
    }
  }

  if (uniqueIds.length === 0) {
    return { resolvedIds: [], resolvedCount: 0 };
  }

  const rows = await db
    .update(scanCases)
    .set({ status: "resolved" })
    .where(and(inArray(scanCases.id, uniqueIds), ne(scanCases.status, "resolved")))
    .returning();

  return {
    resolvedIds: rows.map((row) => row.id),
    resolvedCount: rows.length,
  };
}

/**
 * Records a Surface 2 Fraud Ops authentication audit entry (`ops_audit_logs`).
 * Fails open (`false`) when `DATABASE_URL` is absent or DB write fails so login never blocks.
 */
export async function recordOpsAuditLog(
  params: {
    eventType: OpsAuditEventType;
    actorLabel: string;
    ipHash: string;
    userAgent?: string | null;
    success: boolean;
  },
  db?: AppDb
): Promise<boolean> {
  if (!db && !getServerEnv().DATABASE_URL) {
    return false;
  }

  const targetDb = db ?? getDb();
  const safeActorLabel = params.actorLabel.trim().slice(0, 64) || "unknown";
  const safeUserAgent = params.userAgent
    ? params.userAgent.trim().slice(0, 200) || null
    : null;

  try {
    await targetDb.insert(opsAuditLogs).values({
      eventType: params.eventType,
      actorLabel: safeActorLabel,
      ipHash: params.ipHash,
      userAgent: safeUserAgent,
      success: params.success,
    });
    return true;
  } catch {
    return false;
  }
}

export type { HighPrecisionIocType, IocSighting };

export interface GetIocSightingsOptions {
  windowDays?: number;
  now?: Date;
}

/**
 * Looks up historical sightings across `case_iocs` joined with `scan_cases` (`COOLING_OFF` | `BLOCK`)
 * within `windowDays` in a single Drizzle query (no `.transaction()`), leveraging `case_iocs_entity_lookup_idx`.
 */
export async function getIocSightings(
  iocs: readonly ExtractedIoc[],
  { windowDays = 30, now }: GetIocSightingsOptions = {},
  db?: AppDb
): Promise<IocSighting[]> {
  if (iocs.length === 0 || !Number.isFinite(windowDays) || windowDays <= 0) {
    return [];
  }

  const candidateMap = new Map<
    string,
    {
      entityType: HighPrecisionIocType;
      entityKey: string;
      entityDisplay: string;
    }
  >();

  for (const ioc of iocs) {
    if (!isEligibleReputationIoc(ioc)) {
      continue;
    }
    const cleanKey = ioc.entityKey.trim();
    if (!cleanKey) {
      continue;
    }
    const mapKey = `${ioc.entityType}:${cleanKey}`;
    if (!candidateMap.has(mapKey)) {
      candidateMap.set(mapKey, {
        entityType: ioc.entityType,
        entityKey: cleanKey,
        entityDisplay: ioc.entityDisplay.trim(),
      });
    }
  }

  // Bound OR-clause cardinality against phone-stuffed text payloads (Neon HTTP safety)
  const candidates = Array.from(candidateMap.values()).slice(0, 25);
  if (candidates.length === 0) {
    return [];
  }

  if (!db && !getServerEnv().DATABASE_URL) {
    return [];
  }

  const targetDb = db ?? getDb();
  const nowMs = (now ?? new Date()).getTime();
  const cutoff = new Date(nowMs - windowDays * 24 * 60 * 60 * 1000);

  const entityLookupPredicate =
    candidates.length === 1
      ? and(
          eq(caseIocs.entityType, candidates[0]!.entityType),
          eq(caseIocs.entityKey, candidates[0]!.entityKey)
        )
      : or(
          ...candidates.map((c) =>
            and(
              eq(caseIocs.entityType, c.entityType),
              eq(caseIocs.entityKey, c.entityKey)
            )
          )
        );

  const rows = await targetDb
    .select({
      entityType: caseIocs.entityType,
      entityKey: caseIocs.entityKey,
      entityDisplay: sql<string>`max(${caseIocs.entityDisplay})`,
      sightingCount: sql<number>`count(distinct ${caseIocs.caseId})::int`,
      lastSeenAt: sql<Date | string>`max(${scanCases.createdAt})`,
    })
    .from(caseIocs)
    .innerJoin(scanCases, eq(caseIocs.caseId, scanCases.id))
    .where(
      and(
        entityLookupPredicate,
        inArray(scanCases.verdict, ["COOLING_OFF", "BLOCK"]),
        gte(scanCases.createdAt, cutoff)
      )
    )
    .groupBy(caseIocs.entityType, caseIocs.entityKey)
    .orderBy(
      desc(sql`count(distinct ${caseIocs.caseId})`),
      desc(sql`max(${scanCases.createdAt})`)
    );

  const results: IocSighting[] = [];
  for (const row of rows) {
    if (
      row.entityType !== "bank_account" &&
      row.entityType !== "phone" &&
      row.entityType !== "domain"
    ) {
      continue;
    }
    const count = Number(row.sightingCount);
    if (!Number.isFinite(count) || count < 1) {
      continue;
    }

    const fallbackDisplay =
      candidateMap.get(`${row.entityType}:${row.entityKey}`)?.entityDisplay ??
      "";
    const display = (row.entityDisplay || fallbackDisplay).trim();
    if (
      row.entityType === "domain" &&
      (!display ||
        isOfficialVnDomain(display) ||
        isKnownBenignVnDomain(display))
    ) {
      continue;
    }

    const parsedLastSeen =
      row.lastSeenAt instanceof Date
        ? row.lastSeenAt
        : new Date(row.lastSeenAt);
    const safeLastSeen = Number.isNaN(parsedLastSeen.getTime())
      ? new Date(nowMs)
      : parsedLastSeen;

    results.push({
      entityType: row.entityType,
      entityKey: row.entityKey,
      entityDisplay: display,
      sightingCount: Math.floor(count),
      lastSeenAt: safeLastSeen,
    });
  }

  return results;
}
