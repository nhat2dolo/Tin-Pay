"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { CampaignBriefResult } from "@/lib/core/campaign-brief";
import type { Locale } from "@/lib/i18n/dictionaries";
import { useLocale } from "@/lib/i18n/locale-store";

export interface CampaignBriefDrawerProps {
  open: boolean;
  campaignId: string | null;
  brief: CampaignBriefResult | null;
  isLoading: boolean;
  errorMessage: string | null;
  initialContentLang: Locale;
  onClose: () => void;
  onRetry: () => void;
}

function formatIsoCompact(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")}Z`;
}

export function CampaignBriefDrawer({
  open,
  campaignId,
  brief,
  isLoading,
  errorMessage,
  initialContentLang,
  onClose,
  onRetry,
}: CampaignBriefDrawerProps) {
  const { t } = useLocale();
  const cb = t.workspace.campaignBrief;

  const [contentLang, setContentLang] = useState<Locale>(initialContentLang);
  const [copiedTarget, setCopiedTarget] = useState<
    "customer" | "regulator" | null
  >(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!open) {
    return null;
  }

  const handleCopy = async (
    target: "customer" | "regulator",
    value: string
  ) => {
    try {
      if (!navigator.clipboard?.writeText) {
        return;
      }
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedTarget(null);
      }, 2_000);
    } catch {
      setCopiedTarget(null);
    }
  };

  const activeTitle = brief
    ? contentLang === "en"
      ? brief.titleEn
      : brief.titleVi
    : "";
  const activeTacticSummary = brief
    ? contentLang === "en"
      ? brief.tacticSummaryEn
      : brief.tacticSummaryVi
    : "";
  const activeActions = brief
    ? contentLang === "en"
      ? brief.recommendedActionsEn
      : brief.recommendedActionsVi
    : [];
  const activeCustomerAlert = brief
    ? contentLang === "en"
      ? brief.customerAlertEn
      : brief.customerAlertVi
    : "";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="campaign-brief-drawer-title"
        className="flex h-full max-h-dvh w-full max-w-full min-w-0 flex-col border-l border-slate-200 bg-white text-slate-900 shadow-xl sm:max-w-lg lg:max-w-2xl"
      >
        {/* Top Drawer Header */}
        <div className="shrink-0 border-b border-slate-200 bg-slate-50/80 px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-5 sm:pt-3.5 sm:pb-3.5">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-[#A50064] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>{campaignId ?? "CAMPAIGN"}</span>
                </span>
                {brief && (
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${
                      brief.advisoryTier === "gemini_flash_lite"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-slate-300 bg-white text-slate-700"
                    }`}
                  >
                    {brief.advisoryTier}
                  </span>
                )}
              </div>
              <h3
                id="campaign-brief-drawer-title"
                className="mt-1.5 text-sm font-bold break-words text-slate-900 sm:text-base"
              >
                {cb.drawerTitle}
              </h3>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={cb.closeBtn}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{cb.closeBtn}</span>
            </button>
          </div>

          {/* Mandatory Human-in-the-Loop Warning */}
          <div className="mt-3 flex min-w-0 items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold break-words text-amber-950">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <span>{cb.reviewWarning}</span>
          </div>

          {/* Language Tabs + Runtime Telemetry */}
          <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Brief language"
              className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={contentLang === "vi"}
                onClick={() => setContentLang("vi")}
                className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-bold transition sm:min-h-0 sm:px-2.5 ${
                  contentLang === "vi"
                    ? "bg-[#D82D8B] text-white shadow-xs"
                    : "text-slate-700 hover:bg-pink-50 hover:text-[#A50064]"
                }`}
              >
                {cb.tabVi}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={contentLang === "en"}
                onClick={() => setContentLang("en")}
                className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-bold transition sm:min-h-0 sm:px-2.5 ${
                  contentLang === "en"
                    ? "bg-[#D82D8B] text-white shadow-xs"
                    : "text-slate-700 hover:bg-pink-50 hover:text-[#A50064]"
                }`}
              >
                {cb.tabEn}
              </button>
            </div>

            {brief && (
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-600 tabular-nums">
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5">
                  {cb.tierLabel}:{" "}
                  <strong className="text-slate-900">
                    {brief.advisoryTier === "gemini_flash_lite"
                      ? cb.tierAiLabel
                      : cb.tierDetLabel}
                  </strong>
                </span>
                <span className="max-w-full rounded border border-slate-200 bg-white px-2 py-0.5 break-all">
                  {cb.modelLabel}:{" "}
                  <strong className="text-slate-900">
                    {brief.model ?? cb.deterministicModel}
                  </strong>
                </span>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5">
                  {cb.latencyLabel}:{" "}
                  <strong className="text-slate-900">{brief.latencyMs}ms</strong>
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
          {isLoading ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs font-semibold text-slate-600">
              <Loader2
                className="h-5 w-5 animate-spin text-slate-700"
                aria-hidden="true"
              />
              <span>{cb.loading}</span>
            </div>
          ) : errorMessage ? (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950"
            >
              <p className="font-semibold">{errorMessage}</p>
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#D82D8B] px-3 py-1.5 font-semibold text-white transition hover:bg-[#A50064] sm:min-h-0"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{cb.retryBtn}</span>
              </button>
            </div>
          ) : brief ? (
            <>
              {/* 1. Server-Verified Facts Table */}
              <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>{cb.factsHeading}</span>
                </div>

                <div className="mt-2.5 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {cb.factCases}
                    </span>
                    <span className="mt-0.5 block font-mono text-base font-bold text-slate-900 tabular-nums">
                      {brief.facts.caseCount}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {cb.factAvgRisk}
                    </span>
                    <span className="mt-0.5 block font-mono text-base font-bold text-amber-800 tabular-nums">
                      {brief.facts.avgRiskScore}
                    </span>
                  </div>

                  <div className="col-span-2 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {cb.factVerdicts}
                    </span>
                    <span className="mt-0.5 block font-mono text-xs font-bold break-words text-slate-900 tabular-nums">
                      BLOCK {brief.facts.verdictBreakdown.BLOCK} · COOL{" "}
                      {brief.facts.verdictBreakdown.COOLING_OFF} · WARN{" "}
                      {brief.facts.verdictBreakdown.WARN} · ALLOW{" "}
                      {brief.facts.verdictBreakdown.ALLOW}
                    </span>
                  </div>
                </div>

                <dl className="mt-2.5 space-y-2 text-xs">
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                    <dt className="font-semibold text-slate-600">
                      {cb.factWindow}
                    </dt>
                    <dd className="min-w-0 font-mono text-[11px] font-semibold break-words text-slate-900 tabular-nums">
                      {formatIsoCompact(brief.facts.firstSeenIso)} →{" "}
                      {formatIsoCompact(brief.facts.lastSeenIso)}
                    </dd>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                    <dt className="font-semibold text-slate-600">
                      {cb.factPivotIocs}
                    </dt>
                    <dd className="mt-1.5 flex flex-wrap gap-1.5">
                      {brief.facts.pivotIocs.length === 0 ? (
                        <span className="text-slate-500">{cb.factNone}</span>
                      ) : (
                        brief.facts.pivotIocs.map((ioc, idx) => (
                          <span
                            key={`${ioc.entityType}:${ioc.entityDisplay}:${idx}`}
                            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold break-all text-amber-950"
                          >
                            <span>{ioc.entityDisplay}</span>
                            <span className="text-amber-800">
                              ({ioc.entityType} · {ioc.caseCount})
                            </span>
                          </span>
                        ))
                      )}
                    </dd>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                    <dt className="font-semibold text-slate-600">
                      {cb.factTopPatterns}
                    </dt>
                    <dd className="mt-1.5 flex flex-wrap gap-1.5">
                      {brief.facts.topPatterns.length === 0 ? (
                        <span className="text-slate-500">{cb.factNone}</span>
                      ) : (
                        brief.facts.topPatterns.map((pattern) => (
                          <span
                            key={pattern}
                            className="max-w-full rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold break-all text-slate-800"
                          >
                            {pattern}
                          </span>
                        ))
                      )}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* 2. Title & Tactic Summary + 3 Recommended Actions */}
              <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {cb.tacticHeading}
                </span>
                <h4 className="mt-1 text-sm font-bold break-words text-slate-900">
                  {activeTitle}
                </h4>
                <p className="mt-1.5 text-xs leading-5 break-words text-slate-700">
                  {activeTacticSummary}
                </p>

                <div className="mt-3 border-t border-slate-100 pt-3">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    {cb.actionsHeading}
                  </span>
                  <ol className="mt-1.5 space-y-1.5 text-xs leading-5 text-slate-800">
                    {activeActions.map((action, index) => (
                      <li
                        key={`${index}-${action.slice(0, 24)}`}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 break-words"
                      >
                        {action}
                      </li>
                    ))}
                  </ol>
                </div>
              </section>

              {/* 3. Customer Safety Alert (0 PII) + Copy */}
              <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <FileText
                      className="h-3.5 w-3.5 text-slate-700"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-bold text-slate-900">
                      {cb.customerAlertHeading}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {activeCustomerAlert.length}/280
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy("customer", activeCustomerAlert)
                      }
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 sm:min-h-0"
                    >
                      {copiedTarget === "customer" ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-emerald-700"
                            aria-hidden="true"
                          />
                          <span className="text-emerald-800">
                            {cb.copiedBtn}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{cb.copyBtn}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-5 break-words text-slate-800">
                  {activeCustomerAlert}
                </p>
              </section>

              {/* 4. Regulator / Supervisory Draft Note (VI) + Copy */}
              <section className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <FileText
                      className="h-3.5 w-3.5 text-amber-800"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-bold text-slate-900">
                      {cb.regulatorNoteHeading}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {brief.regulatorNoteVi.length}/600
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy("regulator", brief.regulatorNoteVi)
                      }
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 sm:min-h-0"
                    >
                      {copiedTarget === "regulator" ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-emerald-700"
                            aria-hidden="true"
                          />
                          <span className="text-emerald-800">
                            {cb.copiedBtn}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{cb.copyBtn}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <p className="mt-2 rounded-lg border border-amber-200 bg-white px-3 py-2.5 text-xs leading-5 break-words text-slate-800">
                  {brief.regulatorNoteVi}
                </p>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
