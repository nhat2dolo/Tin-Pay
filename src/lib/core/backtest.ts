import {
  matchesFraudRule,
  type ActiveFraudRule,
  type RuleMatchTarget,
} from "@/lib/core/rule-engine";
import { extractUrlsFromText, analyzeUrl } from "@/lib/core/url-forensics";
import type {
  BacktestSummaryJson,
  HistoricalRawSignalsJson,
  RuleAction,
  RulePatternType,
} from "@/lib/db/schema";

export interface CandidateFraudRule {
  patternType: RulePatternType;
  patternValue: string;
  action: RuleAction;
}

export interface HistoricalTransactionInput {
  txRef: string;
  isScam: boolean;
  category: string;
  amountVnd: number;
  bankBin: string | null;
  accountKeyHmac: string | null;
  accountDisplayMasked: string | null;
  domain: string | null;
  rawSignals: HistoricalRawSignalsJson;
}

export interface BacktestReport extends BacktestSummaryJson {
  matchedTxRefs: string[];
  falsePositiveTxRefs: string[];
}

function roundToFourDecimals(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function toRuleMatchTarget(tx: HistoricalTransactionInput): RuleMatchTarget {
  const domains = new Set<string>();
  const urls: string[] = [];

  if (tx.domain) {
    domains.add(tx.domain.trim().toLowerCase());
  }

  const candidateUrls = [
    ...(tx.rawSignals.url ? [tx.rawSignals.url] : []),
    ...extractUrlsFromText(tx.rawSignals.narrativeSnippet),
  ];

  for (const url of candidateUrls) {
    urls.push(url);
    const analyzed = analyzeUrl(url);
    if (analyzed.normalizedHost) {
      domains.add(analyzed.normalizedHost);
    }
  }

  return {
    bankBin: tx.bankBin,
    accountKeyHmac: tx.accountKeyHmac,
    domains: Array.from(domains),
    urls,
    phoneKeyHmacs: tx.rawSignals.phoneKeyHmac
      ? [tx.rawSignals.phoneKeyHmac.toLowerCase()]
      : [],
    scamPatterns: tx.rawSignals.scamSignals.map((s) => s.toLowerCase()),
    qrPurpose: tx.rawSignals.qrPurpose ?? null,
    text: tx.rawSignals.narrativeSnippet,
  };
}

/**
 * Pure TypeScript Historical Transaction Backtest engine.
 * Evaluates a candidate rule across clean & scam transactions using the exact same
 * rule-matching predicate as Tier 1 live enforcement.
 */
export function runHistoricalBacktest(
  candidateRule: CandidateFraudRule,
  transactions: readonly HistoricalTransactionInput[],
  options?: {
    existingActiveRules?: readonly ActiveFraudRule[];
    evaluatedAt?: string;
  }
): BacktestReport {
  const activeRules = (options?.existingActiveRules ?? []).filter(
    (r) => r.status === "active"
  );

  let totalScams = 0;
  let totalClean = 0;
  let caughtScams = 0;
  let newlyCaughtScams = 0;
  let falsePositives = 0;
  const matchedTxRefs: string[] = [];
  const falsePositiveTxRefs: string[] = [];

  for (const tx of transactions) {
    if (tx.isScam) {
      totalScams += 1;
    } else {
      totalClean += 1;
    }

    const target = toRuleMatchTarget(tx);
    const candidateMatches = matchesFraudRule(candidateRule, target);
    if (!candidateMatches) {
      continue;
    }

    matchedTxRefs.push(tx.txRef);

    if (tx.isScam) {
      caughtScams += 1;
      const alreadyCaught = activeRules.some((active) =>
        matchesFraudRule(active, target)
      );
      if (!alreadyCaught) {
        newlyCaughtScams += 1;
      }
    } else {
      falsePositives += 1;
      falsePositiveTxRefs.push(tx.txRef);
    }
  }

  const falsePositiveRate =
    totalClean > 0 ? roundToFourDecimals(falsePositives / totalClean) : 0;
  const matchedTotal = caughtScams + falsePositives;
  const precision =
    matchedTotal > 0 ? roundToFourDecimals(caughtScams / matchedTotal) : 0;
  const recall =
    totalScams > 0 ? roundToFourDecimals(caughtScams / totalScams) : 0;

  return {
    total: transactions.length,
    totalScams,
    totalClean,
    caughtScams,
    newlyCaughtScams,
    falsePositives,
    falsePositiveRate,
    precision,
    recall,
    evaluatedAt: options?.evaluatedAt ?? new Date().toISOString(),
    matchedTxRefs,
    falsePositiveTxRefs,
  };
}
