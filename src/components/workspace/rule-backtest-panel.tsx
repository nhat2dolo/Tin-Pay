"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Loader2,
  Play,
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

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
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
      <p className="mt-1 text-xs text-slate-600">
        {t.workspace.backtestSubtitle}
      </p>

      {isRunningBacktest ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs font-semibold text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{t.workspace.backtestRunning}</span>
        </div>
      ) : backtestResult && backtestResult.candidates.length > 0 ? (
        <div className="mt-4 max-h-[540px] space-y-3 overflow-y-auto pr-1">
          {isCleanSourceCase && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <div>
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
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  {backtestResult.advisoryTier === "gemini_flash_lite"
                    ? `${t.workspace.backtestAdvisoryAi} (${backtestResult.advisoryModel ?? "flash-lite"})`
                    : t.workspace.backtestAdvisoryDet}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  n = {backtestResult.historicalTxCount}
                </span>
              </div>
              <p className="mt-1 leading-5 text-slate-700">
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
            const isHighFpr = cand.backtest.falsePositiveRate > 0.1;
            const candConfirmKey = `${cand.patternType}:${cand.patternValue}`;
            const confirmed = Boolean(highFprConfirmed[candConfirmKey]);
            const isApproving = approvingKey === cand.id;
            const rationale =
              locale === "en" ? cand.rationaleEn : cand.rationaleVi;

            return (
              <article
                key={cand.id}
                className={`rounded-xl border p-3.5 ${
                  isHighFpr
                    ? "border-rose-300 bg-rose-50/40"
                    : isCleanSourceCase
                      ? "border-amber-200 bg-white"
                      : isRecommended
                        ? "border-emerald-300 bg-emerald-50/30"
                        : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900">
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
                  <span className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                    {cand.patternType} · {cand.action}
                  </span>
                </div>

                <p className="mt-1 font-mono text-[11px] break-all text-slate-600">
                  {cand.patternValue}
                </p>

                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] text-slate-500">
                      {t.workspace.backtestMetricNewScams}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      +{cand.backtest.newlyCaughtScams}
                    </span>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] text-slate-500">
                      {t.workspace.backtestMetricCaught}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {cand.backtest.caughtScams}/{cand.backtest.totalScams}
                    </span>
                  </div>

                  <div
                    className={`rounded-lg border p-2 ${
                      cand.backtest.falsePositives > 0
                        ? "border-rose-300 bg-rose-50"
                        : "border-emerald-200 bg-emerald-50/70"
                    }`}
                  >
                    <span className="block text-[11px] text-slate-600">
                      {t.workspace.backtestMetricFalsePositives}
                    </span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        cand.backtest.falsePositives > 0
                          ? "text-rose-800"
                          : "text-emerald-800"
                      }`}
                    >
                      {cand.backtest.falsePositives} (
                      {formatPercent(cand.backtest.falsePositiveRate)})
                    </span>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] text-slate-500">
                      {t.workspace.backtestMetricPrecision}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatPercent(cand.backtest.precision)}
                    </span>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] text-slate-500">
                      {t.workspace.backtestMetricRecall}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatPercent(cand.backtest.recall)}
                    </span>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <span className="block text-[11px] text-slate-500">
                      {t.workspace.backtestMetricFpr}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatPercent(cand.backtest.falsePositiveRate)}
                    </span>
                  </div>
                </div>

                <p className="mt-2 text-xs leading-5 text-slate-700">
                  {rationale}
                </p>

                {cand.backtest.falsePositiveTxRefs.length > 0 && (
                  <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-900">
                    <span className="font-semibold">
                      {t.workspace.backtestCleanRefsLabel}:{" "}
                    </span>
                    <span className="font-mono">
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
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold text-white transition disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 ${
                      isCleanSourceCase
                        ? "bg-amber-700 hover:bg-amber-800"
                        : "bg-emerald-700 hover:bg-emerald-800"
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
    </section>
  );
}

export function CustomRuleSimulatorCard({
  isRunningBacktest,
  customPatternType,
  customPatternValue,
  customAction,
  customRuleName,
  onCustomPatternTypeChange,
  onCustomPatternValueChange,
  onCustomActionChange,
  onCustomRuleNameChange,
  onRunCustomBacktest,
}: CustomRuleSimulatorCardProps) {
  const { t } = useLocale();

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex items-center gap-2">
        <SlidersHorizontal
          className="h-4 w-4 text-slate-700"
          aria-hidden="true"
        />
        <h2 className="text-sm font-bold text-slate-900">
          {t.workspace.backtestCustomHeading}
        </h2>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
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
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {PATTERN_TYPES.map((pt) => (
              <option key={pt} value={pt}>
                {pt}
              </option>
            ))}
          </select>
        </div>

        <div>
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
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            <option value="BLOCK">BLOCK</option>
            <option value="COOLING_OFF">COOLING_OFF</option>
            <option value="WARN">WARN</option>
          </select>
        </div>

        <div>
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
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div>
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
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>
      </div>

      <button
        type="button"
        disabled={isRunningBacktest || !customPatternValue.trim()}
        onClick={onRunCustomBacktest}
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
      >
        <Play className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t.workspace.backtestRunCustomBtn}</span>
      </button>
    </section>
  );
}

export function RulesLifecycleCard({
  rules,
  approvingKey,
  archivingRuleId,
  onApproveExistingRule,
  onBacktestExistingRule,
  onArchiveRule,
}: RulesLifecycleCardProps) {
  const { t } = useLocale();

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <h2 className="text-sm font-bold text-slate-900">
        {t.workspace.rulesTableHeading}
      </h2>

      {rules.length === 0 ? (
        <p className="mt-2 text-xs text-slate-600">
          {t.workspace.rulesTableEmpty}
        </p>
      ) : (
        <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
          {rules.map((rule) => {
            const isArchiving = archivingRuleId === rule.id;
            const isApproving = approvingKey === rule.id;
            const fprHigh =
              (rule.backtestSummary?.falsePositiveRate ?? 0) > 0.1;

            return (
              <article
                key={rule.id}
                className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${RULE_STATUS_BADGE[rule.status]}`}
                    >
                      {t.workspace.rulesStatusLabels[rule.status]}
                    </span>
                    <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                      {rule.patternType} · {rule.action}
                    </span>
                    {rule.backtestSummary && (
                      <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                        +{rule.backtestSummary.newlyCaughtScams} / FPR{" "}
                        {formatPercent(rule.backtestSummary.falsePositiveRate)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-900">
                    {rule.name}
                  </p>
                  <p className="font-mono text-[11px] break-all text-slate-500">
                    {rule.patternValue}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onBacktestExistingRule(rule)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>{t.workspace.rulesBacktestRowButton}</span>
                  </button>

                  {rule.status === "draft" && (
                    <button
                      type="button"
                      disabled={isApproving || fprHigh}
                      onClick={() => onApproveExistingRule(rule, false)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>{t.workspace.rulesApproveDraftButton}</span>
                    </button>
                  )}

                  {rule.status !== "archived" && (
                    <button
                      type="button"
                      disabled={isArchiving}
                      onClick={() => onArchiveRule(rule.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-50"
                    >
                      <Archive className="h-3 w-3" aria-hidden="true" />
                      <span>{t.workspace.rulesArchiveButton}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
