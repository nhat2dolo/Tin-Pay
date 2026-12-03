"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Loader2,
  Play,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type {
  RuleAction,
  RulePatternType,
  RuleStatus,
} from "@/lib/db/schema";
import { useLocale } from "@/lib/i18n/locale-store";
import type {
  WorkspaceBacktestResponse,
  WorkspaceEvaluatedCandidate,
  WorkspaceRuleItem,
} from "@/components/workspace/types";

interface RuleBacktestPanelProps {
  backtestResult: WorkspaceBacktestResponse | null;
  isRunningBacktest: boolean;
  approvingKey: string | null;
  embedded?: boolean;
  onApproveCandidate: (
    candidate: WorkspaceEvaluatedCandidate,
    confirmHighFalsePositive: boolean
  ) => void;
}

interface CustomRuleSimulatorCardProps {
  isRunningBacktest: boolean;
  customPatternType: RulePatternType;
  customPatternValue: string;
  customAction: RuleAction;
  customRuleName: string;
  embedded?: boolean;
  onCustomPatternTypeChange: (value: RulePatternType) => void;
  onCustomPatternValueChange: (value: string) => void;
  onCustomActionChange: (value: RuleAction) => void;
  onCustomRuleNameChange: (value: string) => void;
  onRunCustomBacktest: () => void;
}

interface RulesLifecycleCardProps {
  rules: readonly WorkspaceRuleItem[];
  approvingKey: string | null;
  archivingRuleId: string | null;
  embedded?: boolean;
  onApproveExistingRule: (
    rule: WorkspaceRuleItem,
    confirmHighFalsePositive: boolean
  ) => void;
  onBacktestExistingRule: (rule: WorkspaceRuleItem) => void;
  onArchiveRule: (ruleId: string) => void;
}

const RULE_STATUS_BADGE: Record<RuleStatus, string> = {
  active: "bg-emerald-100 text-emerald-900 border-emerald-200",
  draft: "bg-amber-100 text-amber-900 border-amber-200",
  archived: "bg-slate-100 text-slate-600 border-slate-200",
};

const PATTERN_TYPES: readonly RulePatternType[] = [
  "bank_account_hmac",
  "domain",
  "qr_purpose_keyword",
  "domain_keyword",
  "phone_hmac",
  "scam_pattern",
  "bank_bin",
];

function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

export function RuleBacktestPanel({
  backtestResult,
  isRunningBacktest,
  approvingKey,
  embedded = false,
  onApproveCandidate,
}: RuleBacktestPanelProps) {
  const { locale, t } = useLocale();
  const [highFprConfirmed, setHighFprConfirmed] = useState<
    Record<string, boolean>
  >({});

  const advisorySummary = backtestResult
    ? locale === "en"
      ? backtestResult.advisorySummaryEn
      : backtestResult.advisorySummaryVi
    : null;

  const isCleanSourceCase = Boolean(
    backtestResult?.isCleanSourceCase ||
      backtestResult?.sourceCaseVerdict === "ALLOW"
  );

  const innerContent = (
    <>
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">
              {t.workspace.backtestHeading}
            </h2>
          </div>
          {backtestResult?.caseId && (
            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
              Case #{backtestResult.caseId.slice(0, 8)}
            </span>
          )}
        </div>
      )}
      <p className={embedded ? "text-xs text-slate-600" : "mt-1 text-xs text-slate-600"}>
        {t.workspace.backtestSubtitle}
      </p>

      {isRunningBacktest ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs font-semibold text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{t.workspace.backtestRunning}</span>
        </div>
      ) : backtestResult && backtestResult.candidates.length > 0 ? (
        <div className="mt-3 min-w-0 space-y-3 xl:max-h-[540px] xl:overflow-y-auto xl:pr-1">
          {isCleanSourceCase && (
            <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <div className="min-w-0 break-words">
                <p className="font-bold">
                  {t.workspace.backtestCleanCaseWarningTitle}
                </p>
                <p className="mt-0.5 leading-5 text-amber-900">
                  {t.workspace.backtestCleanCaseWarningBody}
                </p>
              </div>
            </div>
          )}

          {advisorySummary && (
            <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 font-bold break-words text-slate-900">
                  {backtestResult.advisoryTier === "gemini_flash_lite"
                    ? `${t.workspace.backtestAdvisoryAi} (${backtestResult.advisoryModel ?? "flash-lite"})`
                    : t.workspace.backtestAdvisoryDet}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  n = {backtestResult.historicalTxCount}
                </span>
              </div>
              <p className="mt-1 leading-5 break-words text-slate-700">
                {advisorySummary}
              </p>
            </div>
          )}

          {backtestResult.candidates.map((cand, index) => {
            const isRecommended =
              !isCleanSourceCase && index === backtestResult.recommendedIndex;
            const isZeroDayTargeted =
              isRecommended &&
              cand.backtest.falsePositives === 0 &&
              cand.backtest.newlyCaughtScams === 0;
            const isHighFpr = cand.backtest.falsePositives > 0;
            const candConfirmKey = `${cand.patternType}:${cand.patternValue}`;
            const confirmed = Boolean(highFprConfirmed[candConfirmKey]);
            const isApproving = approvingKey === cand.id;
            const rationale =
              locale === "en" ? cand.rationaleEn : cand.rationaleVi;

            return (
              <article
                key={cand.id}
                className={`min-w-0 rounded-xl border p-3 sm:p-3.5 ${
                  isHighFpr
                    ? "border-rose-300 bg-rose-50/40"
                    : isCleanSourceCase
                      ? "border-amber-200 bg-white"
                      : isRecommended
                        ? "border-emerald-300 bg-emerald-50/30"
                        : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="min-w-0 text-xs font-bold break-words text-slate-900">
                      {cand.name}
                    </span>
                    {isRecommended && !isHighFpr && (
                      <span className="rounded border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                        {isZeroDayTargeted
                          ? t.workspace.backtestZeroDayBadge
                          : t.workspace.backtestRecommendedBadge}
                      </span>
                    )}
                  </div>
                  <span className="max-w-full rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] font-bold break-all text-slate-800">
                    {cand.patternType} · {cand.action}
                  </span>
                </div>

                <p className="mt-1 font-mono text-[11px] break-all text-slate-600">
                  {cand.patternValue}
                </p>

                <div className="mt-2.5 grid min-w-0 grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] leading-tight break-words text-slate-500">
                      {t.workspace.backtestMetricNewScams}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      +{cand.backtest.newlyCaughtScams}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] leading-tight break-words text-slate-500">
                      {t.workspace.backtestMetricCaught}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {cand.backtest.caughtScams}/{cand.backtest.totalScams}
                    </span>
                  </div>

                  <div
                    className={`min-w-0 rounded-lg border p-2 ${
                      cand.backtest.falsePositives > 0
                        ? "border-rose-300 bg-rose-50"
                        : "border-emerald-200 bg-emerald-50/70"
                    }`}
                  >
                    <span className="block text-[11px] leading-tight break-words text-slate-600">
                      {t.workspace.backtestMetricFalsePositives}
                    </span>
                    <span
                      className={`block font-mono text-sm font-bold break-words tabular-nums ${
                        cand.backtest.falsePositives > 0
                          ? "text-rose-800"
                          : "text-emerald-800"
                      }`}
                    >
                      {cand.backtest.falsePositives} (
                      {formatPercent(cand.backtest.falsePositiveRate)})
                    </span>
                  </div>

                  <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] leading-tight break-words text-slate-500">
                      {t.workspace.backtestMetricPrecision}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatPercent(cand.backtest.precision)}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] leading-tight break-words text-slate-500">
                      {t.workspace.backtestMetricRecall}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatPercent(cand.backtest.recall)}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] leading-tight break-words text-slate-500">
                      {t.workspace.backtestMetricFpr}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatPercent(cand.backtest.falsePositiveRate)}
                    </span>
                  </div>
                </div>

                <p className="mt-2 text-xs leading-5 break-words text-slate-700">
                  {rationale}
                </p>

                {cand.backtest.falsePositiveTxRefs.length > 0 && (
                  <div className="mt-2 min-w-0 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs break-words text-rose-900">
                    <span className="font-semibold">
                      {t.workspace.backtestCleanRefsLabel}:{" "}
                    </span>
                    <span className="font-mono break-all">
                      {cand.backtest.falsePositiveTxRefs.join(", ")}
                    </span>
                  </div>
                )}

                {isHighFpr && (
                  <div className="mt-2.5 space-y-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-950">
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-rose-700"
                        aria-hidden="true"
                      />
                      <span>{t.workspace.backtestHighFprWarning}</span>
                    </div>
                    <label className="flex cursor-pointer items-start gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) =>
                          setHighFprConfirmed((prev) => ({
                            ...prev,
                            [candConfirmKey]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 h-4 w-4 rounded border-rose-400 text-rose-700"
                      />
                      <span>{t.workspace.backtestConfirmHighFprLabel}</span>
                    </label>
                  </div>
                )}

                <div className="mt-3">
                  <button
                    type="button"
                    disabled={isApproving || (isHighFpr && !confirmed)}
                    onClick={() => onApproveCandidate(cand, confirmed)}
                    className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold text-white transition disabled:cursor-not-allowed sm:min-h-0 sm:w-auto disabled:bg-slate-200 disabled:text-slate-500 ${
                      isCleanSourceCase
                        ? "bg-amber-700 hover:bg-amber-800"
                        : "bg-gradient-to-r from-[#A50064] to-[#D82D8B] shadow-xs hover:from-[#8C0055] hover:to-[#C02078]"
                    }`}
                  >
                    {isApproving ? (
                      <>
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span>{t.workspace.backtestApprovingButton}</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>{t.workspace.backtestApproveButton}</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-xs text-slate-600">
          {t.workspace.backtestNoCandidates}
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div>{innerContent}</div>;
  }

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
      {innerContent}
    </section>
  );
}

export function CustomRuleSimulatorCard({
  isRunningBacktest,
  customPatternType,
  customPatternValue,
  customAction,
  customRuleName,
  embedded = false,
  onCustomPatternTypeChange,
  onCustomPatternValueChange,
  onCustomActionChange,
  onCustomRuleNameChange,
  onRunCustomBacktest,
}: CustomRuleSimulatorCardProps) {
  const { t } = useLocale();

  const innerContent = (
    <>
      {!embedded && (
        <div className="mb-3 flex items-center gap-2">
          <SlidersHorizontal
            className="h-4 w-4 text-slate-700"
            aria-hidden="true"
          />
          <h2 className="text-sm font-bold text-slate-900">
            {t.workspace.backtestCustomHeading}
          </h2>
        </div>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor="custom-pattern-type"
            className="block text-xs font-semibold text-slate-700"
          >
            {t.workspace.backtestPatternTypeLabel}
          </label>
          <select
            id="custom-pattern-type"
            value={customPatternType}
            onChange={(e) =>
              onCustomPatternTypeChange(e.target.value as RulePatternType)
            }
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:py-1.5 sm:text-sm"
          >
            {PATTERN_TYPES.map((pt) => (
              <option key={pt} value={pt}>
                {pt}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="custom-action"
            className="block text-xs font-semibold text-slate-700"
          >
            {t.workspace.backtestActionLabel}
          </label>
          <select
            id="custom-action"
            value={customAction}
            onChange={(e) =>
              onCustomActionChange(e.target.value as RuleAction)
            }
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:py-1.5 sm:text-sm"
          >
            <option value="BLOCK">BLOCK</option>
            <option value="COOLING_OFF">COOLING_OFF</option>
            <option value="WARN">WARN</option>
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="custom-pattern-value"
            className="block text-xs font-semibold text-slate-700"
          >
            {t.workspace.backtestPatternValueLabel}
          </label>
          <input
            id="custom-pattern-value"
            type="text"
            value={customPatternValue}
            onChange={(e) => onCustomPatternValueChange(e.target.value)}
            placeholder={t.workspace.backtestPatternValuePlaceholder}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:py-1.5 sm:text-sm"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="custom-rule-name"
            className="block text-xs font-semibold text-slate-700"
          >
            {t.workspace.backtestRuleNameLabel}
          </label>
          <input
            id="custom-rule-name"
            type="text"
            value={customRuleName}
            onChange={(e) => onCustomRuleNameChange(e.target.value)}
            placeholder={t.workspace.backtestRuleNamePlaceholder}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:py-1.5 sm:text-sm"
          />
        </div>
      </div>

      <button
        type="button"
        disabled={isRunningBacktest || !customPatternValue.trim()}
        onClick={onRunCustomBacktest}
        className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#D82D8B] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#A50064] disabled:opacity-50 sm:min-h-0 sm:w-auto"
      >
        <Play className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t.workspace.backtestRunCustomBtn}</span>
      </button>
    </>
  );

  if (embedded) {
    return <div>{innerContent}</div>;
  }

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
      {innerContent}
    </section>
  );
}

type RulesStatusFilter = "all" | RuleStatus;

export function RulesLifecycleCard({
  rules,
  approvingKey,
  archivingRuleId,
  embedded = false,
  onApproveExistingRule,
  onBacktestExistingRule,
  onArchiveRule,
}: RulesLifecycleCardProps) {
  const { t } = useLocale();
  const [statusFilter, setStatusFilter] = useState<RulesStatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const filteredRules = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rules.filter((rule) => {
      if (statusFilter !== "all" && rule.status !== statusFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        rule.name.toLowerCase().includes(query) ||
        rule.patternValue.toLowerCase().includes(query) ||
        rule.patternType.toLowerCase().includes(query) ||
        rule.action.toLowerCase().includes(query)
      );
    });
  }, [rules, searchQuery, statusFilter]);

  const statusFilters: Array<{
    key: RulesStatusFilter;
    label: string;
    count: number;
  }> = [
    { key: "all", label: t.workspace.rulesFilterAll, count: rules.length },
    {
      key: "active",
      label: t.workspace.rulesStatusLabels.active,
      count: rules.filter((r) => r.status === "active").length,
    },
    {
      key: "draft",
      label: t.workspace.rulesStatusLabels.draft,
      count: rules.filter((r) => r.status === "draft").length,
    },
    {
      key: "archived",
      label: t.workspace.rulesStatusLabels.archived,
      count: rules.filter((r) => r.status === "archived").length,
    },
  ];

  const innerContent = (
    <>
      {!embedded && (
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          {t.workspace.rulesTableHeading}
        </h2>
      )}

      {/* Search & Status Filter Toolbar (stacked on mobile, single row on sm+) */}
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.workspace.rulesSearchPlaceholder}
            aria-label={t.workspace.rulesSearchPlaceholder}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-2.5 pl-8 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:py-1.5 sm:text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:gap-1">
          {statusFilters.map((opt) => {
            const active = statusFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(opt.key)}
                className={`min-h-[40px] rounded-lg border px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition sm:min-h-0 ${
                  active
                    ? "border-[#D82D8B] bg-[#D82D8B] text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {opt.label}{" "}
                <span className="font-mono tabular-nums">({opt.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredRules.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
          {t.workspace.rulesTableEmpty}
        </div>
      ) : (
        <>
        {/* Mobile card list (< md) */}
        <ul className="mt-3 space-y-2.5 md:hidden">
          {filteredRules.map((rule) => {
            const isArchiving = archivingRuleId === rule.id;
            const isApproving = approvingKey === rule.id;
            const fprHigh = (rule.backtestSummary?.falsePositives ?? 0) > 0;

            return (
              <li
                key={rule.id}
                className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${RULE_STATUS_BADGE[rule.status]}`}
                  >
                    {t.workspace.rulesStatusLabels[rule.status]}
                  </span>
                  <span className="inline-block max-w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold break-all text-slate-800">
                    {rule.patternType} · {rule.action}
                  </span>
                  <span className="ml-auto font-mono text-[11px] text-slate-700 tabular-nums">
                    {rule.backtestSummary ? (
                      <>
                        +{rule.backtestSummary.newlyCaughtScams} /{" "}
                        {formatPercent(rule.backtestSummary.falsePositiveRate)}
                      </>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </span>
                </div>

                <p className="mt-2 text-xs font-semibold break-words text-slate-900">
                  {rule.name}
                </p>
                <p className="mt-0.5 font-mono text-[11px] break-all text-slate-500">
                  {rule.patternValue}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onBacktestExistingRule(rule)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg odd:last:col-span-2 border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.workspace.rulesBacktestRowButton}</span>
                  </button>

                  {rule.status === "draft" && (
                    <button
                      type="button"
                      disabled={isApproving || fprHigh}
                      onClick={() => onApproveExistingRule(rule, false)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg odd:last:col-span-2 bg-[#D82D8B] px-3 text-xs font-bold text-white hover:bg-[#A50064] disabled:opacity-50"
                    >
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{t.workspace.rulesApproveDraftButton}</span>
                    </button>
                  )}

                  {rule.status !== "archived" && (
                    <button
                      type="button"
                      disabled={isArchiving}
                      onClick={() => onArchiveRule(rule.id)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg odd:last:col-span-2 border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-50"
                    >
                      <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.workspace.rulesArchiveButton}</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {/* Desktop/tablet table (md+) */}
        <div className="mt-3 hidden max-h-[540px] overflow-auto rounded-lg border border-slate-200 md:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-2.5 py-2 whitespace-nowrap">
                  {t.workspace.rulesColStatus}
                </th>
                <th className="px-2.5 py-2 whitespace-nowrap">
                  {t.workspace.rulesColTypeAction}
                </th>
                <th className="px-2.5 py-2">
                  {t.workspace.rulesColNamePattern}
                </th>
                <th className="px-2.5 py-2 whitespace-nowrap">
                  {t.workspace.rulesColBacktest}
                </th>
                <th className="px-2.5 py-2 text-right whitespace-nowrap">
                  {t.workspace.rulesColActions}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredRules.map((rule) => {
                const isArchiving = archivingRuleId === rule.id;
                const isApproving = approvingKey === rule.id;
                const fprHigh =
                  (rule.backtestSummary?.falsePositives ?? 0) > 0;

                return (
                  <tr
                    key={rule.id}
                    className="align-top transition hover:bg-slate-50/80"
                  >
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${RULE_STATUS_BADGE[rule.status]}`}
                      >
                        {t.workspace.rulesStatusLabels[rule.status]}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <span className="inline-block rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                        {rule.patternType} · {rule.action}
                      </span>
                    </td>
                    <td className="min-w-[200px] max-w-[320px] px-2.5 py-2.5">
                      <p className="font-semibold text-slate-900">{rule.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] break-all text-slate-500">
                        {rule.patternValue}
                      </p>
                    </td>
                    <td className="px-2.5 py-2.5 font-mono text-[11px] whitespace-nowrap text-slate-700 tabular-nums">
                      {rule.backtestSummary ? (
                        <span>
                          +{rule.backtestSummary.newlyCaughtScams} /{" "}
                          {formatPercent(
                            rule.backtestSummary.falsePositiveRate
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onBacktestExistingRule(rule)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Play className="h-3 w-3" aria-hidden="true" />
                          <span>{t.workspace.rulesBacktestRowButton}</span>
                        </button>

                        {rule.status === "draft" && (
                          <button
                            type="button"
                            disabled={isApproving || fprHigh}
                            onClick={() => onApproveExistingRule(rule, false)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#D82D8B] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#A50064] disabled:opacity-50"
                          >
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>{t.workspace.rulesApproveDraftButton}</span>
                          </button>
                        )}

                        {rule.status !== "archived" && (
                          <button
                            type="button"
                            disabled={isArchiving}
                            onClick={() => onArchiveRule(rule.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-50"
                          >
                            <Archive className="h-3 w-3" aria-hidden="true" />
                            <span>{t.workspace.rulesArchiveButton}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
    </>
  );

  if (embedded) {
    return <div>{innerContent}</div>;
  }

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
      {innerContent}
    </section>
  );
}
