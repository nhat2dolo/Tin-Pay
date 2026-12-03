import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const verdictLevelEnum = pgEnum("verdict_level", [
  "ALLOW",
  "WARN",
  "COOLING_OFF",
  "BLOCK",
]);

export const fallbackModeEnum = pgEnum("fallback_mode", [
  "none",
  "flash_lite",
  "deterministic_tier1",
]);

export const caseStatusEnum = pgEnum("case_status", [
  "open",
  "escalated",
  "resolved",
]);

export const iocEntityTypeEnum = pgEnum("ioc_entity_type", [
  "bank_account",
  "bank_bin",
  "domain",
  "phone",
  "scam_pattern",
]);

export const ruleStatusEnum = pgEnum("rule_status", [
  "draft",
  "active",
  "archived",
]);

export const ruleActionEnum = pgEnum("rule_action", [
  "WARN",
  "COOLING_OFF",
  "BLOCK",
]);

export const rulePatternTypeEnum = pgEnum("rule_pattern_type", [
  "bank_account_hmac",
  "bank_bin",
  "domain",
  "domain_keyword",
  "phone_hmac",
  "scam_pattern",
  "qr_purpose_keyword",
]);

export const opsAuditEventTypeEnum = pgEnum("ops_audit_event_type", [
  "login_success",
  "login_failed",
  "logout",
]);

export type VerdictLevel = (typeof verdictLevelEnum.enumValues)[number];
export type FallbackMode = (typeof fallbackModeEnum.enumValues)[number];
export type CaseStatus = (typeof caseStatusEnum.enumValues)[number];
export type IocEntityType = (typeof iocEntityTypeEnum.enumValues)[number];
export type RuleStatus = (typeof ruleStatusEnum.enumValues)[number];
export type RuleAction = (typeof ruleActionEnum.enumValues)[number];
export type RulePatternType = (typeof rulePatternTypeEnum.enumValues)[number];
export type OpsAuditEventType =
  (typeof opsAuditEventTypeEnum.enumValues)[number];

export interface EvidenceUrlSignalJson {
  rawUrl: string;
  normalizedHost: string;
  isOfficial: boolean;
  riskScore: number;
  signals: string[];
}

export interface EvidenceVietQrJson {
  isValid: boolean;
  crcValid: boolean;
  bankBin: string | null;
  bankShortName: string | null;
  bankName: string | null;
  merchantName?: string | null;
  accountDisplayMasked: string | null;
  accountKeyHmac: string | null;
  serviceCode: string | null;
  amountVnd: number | null;
  currencyCode: string | null;
  countryCode: string | null;
  purposeMasked: string | null;
  isDynamic: boolean;
  warnings: string[];
  errorCode: string | null;
}

export interface EvidenceHeuristicSignalJson {
  code: string;
  category: string;
  weight: number;
  detail: string;
}

export interface EvidenceBundleJson {
  vietqr: EvidenceVietQrJson | null;
  urls: EvidenceUrlSignalJson[];
  matchedRuleIds: string[];
  heuristicSignals: EvidenceHeuristicSignalJson[];
  promptInjectionDetected: boolean;
  promptInjectionPatterns: string[];
  reverseQuestions: {
    vi: [string, string, string];
    en: [string, string, string];
  };
  sandboxedInputPreview: string;
  semanticVector256?: number[];
}

export interface BacktestSummaryJson {
  total: number;
  totalScams: number;
  totalClean: number;
  caughtScams: number;
  newlyCaughtScams: number;
  falsePositives: number;
  falsePositiveRate: number;
  precision: number;
  recall: number;
  evaluatedAt: string;
}

export interface HistoricalRawSignalsJson {
  url?: string;
  qrPurpose?: string;
  narrativeSnippet: string;
  scamSignals: string[];
  phoneKeyHmac?: string;
  phoneDisplayMasked?: string;
}

/**
 * Scan cases submitted from Surface 1.
 * All persisted summaries and evidence bundles must be PII-masked before storage.
 */
export const scanCases = pgTable(
  "scan_cases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    maskedInputSummary: text("masked_input_summary").notNull(),
    riskScore: integer("risk_score").notNull(),
    verdict: verdictLevelEnum("verdict").notNull(),
    fallbackMode: fallbackModeEnum("fallback_mode")
      .default("deterministic_tier1")
      .notNull(),
    evidenceBundle: jsonb("evidence_bundle")
      .$type<EvidenceBundleJson>()
      .notNull(),
    status: caseStatusEnum("status").default("open").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("scan_cases_status_created_idx").on(t.status, t.createdAt)]
);

/**
 * Normalized IOC entities extracted from scan cases for Fraud Entity Graph linkage.
 * `entity_key` stores a 64-char HMAC-SHA256 hex digest (zero collision, zero raw PII);
 * `entity_display` stores a human-readable PII-masked label for UI rendering.
 */
export const caseIocs = pgTable(
  "case_iocs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: uuid("case_id")
      .notNull()
      .references(() => scanCases.id, { onDelete: "cascade" }),
    entityType: iocEntityTypeEnum("entity_type").notNull(),
    entityKey: text("entity_key").notNull(),
    entityDisplay: text("entity_display").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("case_iocs_case_entity_uniq").on(
      t.caseId,
      t.entityType,
      t.entityKey
    ),
    index("case_iocs_entity_lookup_idx").on(t.entityType, t.entityKey),
  ]
);

/**
 * Fraud rules proposed on Surface 2 and enforced live by Surface 1 (Zero RAM Cache).
 * Convention for `pattern_value`:
 * - `bank_account_hmac` / `phone_hmac`: 64-char lowercase HMAC-SHA256 hex digest.
 * - `bank_bin` / `domain` / `domain_keyword` / `scam_pattern` / `qr_purpose_keyword`:
 *   canonical normalized readable value.
 */
export const fraudRules = pgTable(
  "fraud_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    status: ruleStatusEnum("status").default("draft").notNull(),
    patternType: rulePatternTypeEnum("pattern_type").notNull(),
    patternValue: text("pattern_value").notNull(),
    action: ruleActionEnum("action").notNull(),
    sourceCaseId: uuid("source_case_id").references(() => scanCases.id, {
      onDelete: "set null",
    }),
    backtestSummary: jsonb("backtest_summary").$type<BacktestSummaryJson>(),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("fraud_rules_status_idx").on(t.status),
    index("fraud_rules_source_case_idx").on(t.sourceCaseId),
  ]
);

/**
 * Anonymized historical transaction corpus for Historical Transaction Backtest.
 */
export const historicalTransactions = pgTable(
  "historical_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    txRef: text("tx_ref").notNull().unique(),
    isScam: boolean("is_scam").notNull(),
    category: text("category").notNull(),
    amountVnd: bigint("amount_vnd", { mode: "number" }).notNull(),
    bankBin: text("bank_bin"),
    accountKeyHmac: text("account_key_hmac"),
    accountDisplayMasked: text("account_display_masked"),
    domain: text("domain"),
    rawSignals: jsonb("raw_signals")
      .$type<HistoricalRawSignalsJson>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("historical_tx_is_scam_idx").on(t.isScam)]
);

/**
 * Audit trail for Surface 2 Fraud Ops authentication lifecycle (zero raw IPs, zero passcodes).
 */
export const opsAuditLogs = pgTable(
  "ops_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventType: opsAuditEventTypeEnum("event_type").notNull(),
    actorLabel: text("actor_label").notNull(),
    ipHash: text("ip_hash").notNull(),
    userAgent: text("user_agent"),
    success: boolean("success").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("ops_audit_logs_created_idx").on(t.createdAt),
    index("ops_audit_logs_actor_idx").on(t.actorLabel),
  ]
);

export type ScanCaseRow = typeof scanCases.$inferSelect;
export type NewScanCaseRow = typeof scanCases.$inferInsert;
export type CaseIocRow = typeof caseIocs.$inferSelect;
export type NewCaseIocRow = typeof caseIocs.$inferInsert;
export type FraudRuleRow = typeof fraudRules.$inferSelect;
export type NewFraudRuleRow = typeof fraudRules.$inferInsert;
export type HistoricalTransactionRow =
  typeof historicalTransactions.$inferSelect;
export type NewHistoricalTransactionRow =
  typeof historicalTransactions.$inferInsert;
export type OpsAuditLogRow = typeof opsAuditLogs.$inferSelect;
export type NewOpsAuditLogRow = typeof opsAuditLogs.$inferInsert;

export const schema = {
  scanCases,
  caseIocs,
  fraudRules,
  historicalTransactions,
  opsAuditLogs,
} as const;
