"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  FileText,
  Flag,
  HelpCircle,
  Loader2,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useLocale } from "@/lib/i18n/locale-store";
import type {
  AnalyzeApiResponse,
  EscalateApiResponse,
} from "@/components/shield/types";

interface VerdictPanelProps {
  result: AnalyzeApiResponse;
  checkedQuestions: boolean[];
  onToggleQuestion: (index: number) => void;
}

export function VerdictPanel({
  result,
  checkedQuestions,
  onToggleQuestion,
}: VerdictPanelProps) {
  const { locale, t } = useLocale();
  const [isEscalating, setIsEscalating] = useState(false);
  const [escalateFeedback, setEscalateFeedback] = useState<{
    kind: "ok" | "warn" | "error";
    text: string;
  } | null>(null);

  const verdictStyle =
    result.verdict === "ALLOW"
      ? {
          card: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
          badge: "bg-emerald-700 text-white",
          icon: ShieldCheck,
        }
      : result.verdict === "WARN"
        ? {
            card: "border-amber-200 bg-amber-50/80 text-amber-950",
            badge: "bg-amber-600 text-white",
            icon: AlertTriangle,
          }
        : result.verdict === "COOLING_OFF"
          ? {
              card: "border-orange-200 bg-orange-50/80 text-orange-950",
              badge: "bg-orange-600 text-white",
              icon: Clock,
            }
          : {
              card: "border-rose-300 bg-rose-50 text-rose-950",
              badge: "bg-rose-700 text-white",
              icon: ShieldAlert,
            };

  const VerdictIcon = verdictStyle.icon;
  const localizedExplanation =
    locale === "en" ? result.explanationEn : result.explanationVi;
  const localizedTactics =
    locale === "en"
      ? (result.manipulationTacticsEn ?? result.manipulationTactics)
      : (result.manipulationTacticsVi ?? result.manipulationTactics);
  const localizedOcrSummary =
    locale === "en"
      ? result.extractedChatSummaryEn
      : result.extractedChatSummaryVi;
  const localizedQuestions =
    locale === "en"
      ? result.evidenceBundle.reverseQuestions.en
      : result.evidenceBundle.reverseQuestions.vi;
  const iocSightings = result.iocSightings ?? [];

  const handleEscalate = async () => {
    if (!result.caseId || !result.persisted) {
      setEscalateFeedback({
        kind: "warn",
        text: t.shield.escalateUnavailable,
      });
      return;
    }

    setIsEscalating(true);
    setEscalateFeedback(null);

    try {
      const response = await fetch(`/api/cases/${result.caseId}/escalate`, {
        method: "POST",
      });
      const data = (await response.json()) as EscalateApiResponse;

      if (response.status === 409) {
        setEscalateFeedback({
          kind: "warn",
          text: t.shield.escalateResolved,
        });
      } else if (!response.ok || !data.ok) {
        setEscalateFeedback({
          kind: "error",
          text: t.shield.escalateUnavailable,
        });
      } else {
        setEscalateFeedback({
          kind: "ok",
          text: t.shield.escalatedDone,
        });
      }
    } catch {
      setEscalateFeedback({
        kind: "error",
        text: t.shield.escalateUnavailable,
      });
    } finally {
      setIsEscalating(false);
    }
  };

  const handleDownloadDossier = () => {
    const dossier = {
      generatedAt: new Date().toISOString(),
      product: "Tin Pay Pre-Payment Shield",
      caseId: result.caseId,
      verdict: result.verdict,
      riskScore: result.riskScore,
      tierUsed: result.tierUsed,
      modelUsed: result.modelUsed,
      fallbackMode: result.fallbackMode,
      fallbackReason: result.fallbackReason,
      latencyMs: result.latencyMs,
      maskedInputSummary: result.maskedInputSummary,
      explanationVi: result.explanationVi,
      explanationEn: result.explanationEn,
      manipulationTactics: localizedTactics,
      manipulationTacticsVi: result.manipulationTacticsVi,
      manipulationTacticsEn: result.manipulationTacticsEn,
      extractedRecipientName: result.extractedRecipientName,
      extractedChatSummaryVi: result.extractedChatSummaryVi,
      extractedChatSummaryEn: result.extractedChatSummaryEn,
      reverseQuestions: result.evidenceBundle.reverseQuestions,
      iocs: result.iocs,
      iocSightings,
      evidenceBundle: result.evidenceBundle,
    };

    const blob = new Blob([JSON.stringify(dossier, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tinpay-forensic-dossier-${result.caseId ?? "local"}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Main Verdict Card */}
      <section className={`rounded-2xl border p-5 sm:p-6 ${verdictStyle.card}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-sm font-bold ${verdictStyle.badge}`}
          >
            <VerdictIcon className="h-4 w-4" aria-hidden="true" />
            <span>{t.shield.verdictLabels[result.verdict]}</span>
          </span>

          <div className="rounded-xl bg-white/90 px-3 py-1.5 text-sm font-bold text-slate-900 ring-1 ring-slate-200">
            {t.shield.riskScoreLabel}: {result.riskScore}/100
          </div>
        </div>

        {iocSightings.length > 0 && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-amber-400/90 bg-amber-100/90 p-3.5 text-amber-950 shadow-xs"
          >
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-900">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <span>{t.shield.iocReputationHeading}</span>
            </div>
            <ul className="mt-1.5 space-y-1 text-sm leading-6 font-semibold text-amber-950">
              {iocSightings.map((sighting, idx) => (
                <li
                  key={`${sighting.entityType}:${sighting.entityDisplay}:${idx}`}
                >
                  {t.shield.iocReputationItem
                    .replace("{entity}", sighting.entityDisplay)
                    .replace("{count}", String(sighting.sightingCount))}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4">
          <h2 className="text-sm font-bold uppercase tracking-wide opacity-80">
            {t.shield.explanationHeading}
          </h2>
          <p className="mt-1.5 text-base leading-7 font-medium">
            {localizedExplanation}
          </p>
        </div>

        {localizedTactics.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide opacity-80">
              {t.shield.tacticsHeading}
            </h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {localizedTactics.map((tactic) => (
                <span
                  key={tactic}
                  className="rounded-lg bg-white/90 px-2.5 py-1 text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
                >
                  {tactic}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {(localizedOcrSummary || result.extractedRecipientName) && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-sky-950 sm:p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-sky-900">
            <FileText className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <span>{t.shield.ocrContextHeading}</span>
          </div>
          {localizedOcrSummary && (
            <p className="mt-2 text-sm leading-6 text-slate-800">
              {localizedOcrSummary}
            </p>
          )}
          {result.extractedRecipientName && (
            <p className="mt-1.5 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">
                {t.shield.ocrRecipientLabel}:{" "}
              </span>
              <span className="font-bold text-slate-900">
                {result.extractedRecipientName}
              </span>
            </p>
          )}
        </section>
      )}

      {/* 3 Reverse-Verification Questions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-pink-700" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">
            {t.shield.questionsHeading}
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">{t.shield.questionsHint}</p>

        <ul className="mt-3 space-y-2.5">
          {localizedQuestions.map((question, idx) => (
            <li key={question}>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm leading-6 text-slate-800 transition hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={Boolean(checkedQuestions[idx])}
                  onChange={() => onToggleQuestion(idx)}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-pink-700"
                />
                <span>{question}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      {/* IOC Summary + Transparent Execution Badge + Escalation + Dossier */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {t.shield.iocsHeading}
          </h2>
          {result.iocs.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">{t.shield.noIocs}</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {result.iocs.map((ioc) => (
                <span
                  key={`${ioc.entityType}:${ioc.entityKey}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800"
                >
                  <span className="font-mono text-[10px] font-bold uppercase text-slate-500">
                    {ioc.entityType}
                  </span>
                  <span className="font-semibold">{ioc.entityDisplay}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        <hr className="border-slate-200" />

        <div className="space-y-2 text-xs text-slate-600">
          <div className="flex items-center gap-1.5 font-bold text-slate-900">
            <Cpu className="h-4 w-4 text-pink-700" aria-hidden="true" />
            <span>{t.shield.tierBadgeHeading}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-md bg-slate-100 px-2.5 py-1 font-semibold text-slate-900">
              {t.shield.tierLabels[result.tierUsed]}
            </span>
            {result.modelUsed && (
              <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-slate-800">
                {result.modelUsed}
              </span>
            )}
            <span className="rounded-md bg-slate-100 px-2.5 py-1">
              {t.shield.fallbackReasonLabel}:{" "}
              <strong className="font-mono text-slate-900">
                {result.fallbackReason}
              </strong>
            </span>
            <span className="rounded-md bg-slate-100 px-2.5 py-1">
              {t.shield.latencyLabel}:{" "}
              <strong className="font-mono text-slate-900">
                {result.latencyMs}ms
              </strong>
            </span>
            <span
              className={`rounded-md px-2.5 py-1 font-semibold ${
                result.persisted
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {result.persisted
                ? t.shield.persistedOk
                : t.shield.persistedSkipped}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1 print:hidden">
          <button
            type="button"
            onClick={handleEscalate}
            disabled={isEscalating}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            {isEscalating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>{t.shield.escalatingButton}</span>
              </>
            ) : (
              <>
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.shield.escalateButton}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadDossier}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.shield.downloadDossier}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.shield.printDossier}</span>
          </button>
        </div>

        {escalateFeedback && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              escalateFeedback.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : escalateFeedback.kind === "warn"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            {escalateFeedback.kind === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{escalateFeedback.text}</span>
          </div>
        )}
      </section>
    </div>
  );
}
