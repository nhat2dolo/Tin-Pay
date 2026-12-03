"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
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
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import type { VerdictLevel } from "@/lib/db/schema";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { useLocale } from "@/lib/i18n/locale-store";
import { useEasyRead } from "@/components/app-header";
import { ActionCard } from "@/components/shield/action-card";
import type {
  AnalyzeApiResponse,
  AnalyzeStreamStatus,
  EscalateApiResponse,
} from "@/components/shield/types";

interface VerdictPanelProps {
  result: AnalyzeApiResponse;
  checkedQuestions: boolean[];
  onToggleQuestion: (index: number) => void;
  streamStatus?: AnalyzeStreamStatus;
}

function noopSubscribe(): () => void {
  return () => {};
}

function getClientSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance !== "undefined"
  );
}

function getServerSpeechSupported(): boolean {
  return false;
}

function formatSimilarityPct(rawSimilarity: number): number {
  if (!Number.isFinite(rawSimilarity) || rawSimilarity <= 0) return 0;
  const scaled = rawSimilarity <= 1 ? rawSimilarity * 100 : rawSimilarity;
  return Math.min(100, Math.round(scaled));
}

const VERDICT_SEVERITY_RANK: Record<VerdictLevel, number> = {
  ALLOW: 0,
  WARN: 1,
  COOLING_OFF: 2,
  BLOCK: 3,
};

function resolveAiLiftBadge(
  result: AnalyzeApiResponse,
  shieldDict: Dictionary["shield"]
): { text: string; elevated: boolean } | null {
  if (
    result.tier1Verdict === undefined ||
    result.tier1RiskScore === undefined
  ) {
    return null;
  }

  const replaceTokens = (template: string) =>
    template
      .replace("{tier1Verdict}", result.tier1Verdict ?? result.verdict)
      .replace("{tier1Score}", String(result.tier1RiskScore ?? result.riskScore))
      .replace("{finalVerdict}", result.verdict)
      .replace("{finalScore}", String(result.riskScore));

  const isTier2Used =
    result.tierUsed === "tier2_primary" || result.tierUsed === "tier2_fallback";
  const verdictRaised =
    VERDICT_SEVERITY_RANK[result.verdict] >
    VERDICT_SEVERITY_RANK[result.tier1Verdict];
  const scoreRaisedOnNonAllow =
    result.verdict !== "ALLOW" && result.riskScore > result.tier1RiskScore;
  const didRaise = verdictRaised || scoreRaisedOnNonAllow;

  if (isTier2Used && didRaise) {
    return {
      text: replaceTokens(shieldDict.aiLiftElevated),
      elevated: true,
    };
  }

  if (result.tierUsed === "tier1_fallback" && didRaise) {
    return {
      text: replaceTokens(shieldDict.aiLiftImageFloor),
      elevated: true,
    };
  }

  if (result.tierUsed === "tier1_short_circuit") {
    return {
      text: replaceTokens(shieldDict.aiLiftShortCircuit),
      elevated: false,
    };
  }

  if (isTier2Used) {
    return {
      text: replaceTokens(shieldDict.aiLiftAligned),
      elevated: false,
    };
  }

  return {
    text: replaceTokens(shieldDict.aiLiftTier1Only),
    elevated: false,
  };
}

export function VerdictPanel({
  result,
  checkedQuestions,
  onToggleQuestion,
  streamStatus = "done",
}: VerdictPanelProps) {
  const { locale, t } = useLocale();
  const { easyRead } = useEasyRead();
  const speechSupported = useSyncExternalStore(
    noopSubscribe,
    getClientSpeechSupported,
    getServerSpeechSupported
  );

  const [isEscalating, setIsEscalating] = useState(false);
  const [speakingSessionKey, setSpeakingSessionKey] = useState<string | null>(
    null
  );
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const [escalateFeedback, setEscalateFeedback] = useState<{
    kind: "ok" | "warn" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      utteranceRef.current = null;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [locale, result.verdict, result.riskScore, result.explanationVi, result.explanationEn]);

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
  const similarScripts = result.similarScripts ?? [];
  const aiLiftBadge =
    streamStatus === "done" ? resolveAiLiftBadge(result, t.shield) : null;

  const currentSpeechKey = `${locale}:${result.verdict}:${result.riskScore}:${localizedExplanation}`;
  const isSpeaking = speakingSessionKey === currentSpeechKey;

  const handleToggleSpeech = () => {
    if (!speechSupported) return;

    if (isSpeaking) {
      utteranceRef.current = null;
      window.speechSynthesis.cancel();
      setSpeakingSessionKey(null);
      return;
    }

    window.speechSynthesis.cancel();
    const speechText = [
      `${t.shield.verdictLabels[result.verdict]}.`,
      `${t.shield.riskScoreLabel}: ${result.riskScore} / 100.`,
      localizedExplanation,
      `${t.shield.questionsHeading}:`,
      ...localizedQuestions.map((q, idx) => `${idx + 1}. ${q}`),
    ].join(" ");

    const utterance = new window.SpeechSynthesisUtterance(speechText);
    utteranceRef.current = utterance;
    const targetLang = locale === "en" ? "en-US" : "vi-VN";
    utterance.lang = targetLang;

    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const matchedVoice = voices.find((v) =>
      v.lang.toLowerCase().startsWith(locale === "en" ? "en" : "vi")
    );
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    const sessionKey = currentSpeechKey;
    utterance.onend = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
      }
      setSpeakingSessionKey((prev) => (prev === sessionKey ? null : prev));
    };
    utterance.onerror = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
      }
      setSpeakingSessionKey((prev) => (prev === sessionKey ? null : prev));
    };
    setSpeakingSessionKey(sessionKey);
    window.speechSynthesis.speak(utterance);
  };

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
      tier1Verdict: result.tier1Verdict,
      tier1RiskScore: result.tier1RiskScore,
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
      similarScripts: result.similarScripts,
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

  const technicalDetailsInner = (
    <div className="space-y-4">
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
                className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800"
              >
                <span className="shrink-0 font-mono text-[10px] font-bold text-slate-500 uppercase">
                  {ioc.entityType}
                </span>
                <span className="min-w-0 font-semibold break-all">
                  {ioc.entityDisplay}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      <hr className="border-slate-200" />

      <div className="space-y-2 text-xs text-slate-600">
        <div className="flex items-center gap-1.5 font-bold text-slate-900">
          <Cpu className="h-4 w-4 shrink-0 text-[#D82D8B]" aria-hidden="true" />
          <span>{t.shield.tierBadgeHeading}</span>
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 font-semibold text-slate-900">
            {t.shield.tierLabels[result.tierUsed]}
          </span>
          {result.modelUsed && (
            <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono break-all text-slate-800">
              {result.modelUsed}
            </span>
          )}
          <span className="rounded-md bg-slate-100 px-2.5 py-1 break-words">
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
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Progressive 2-Phase Stream Status Bar */}
      {streamStatus !== "done" && (
        <div
          role="status"
          aria-live="polite"
          data-testid="progressive-stream-banner"
          className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-2xs sm:text-sm ${
            streamStatus === "slow_ai"
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-pink-200 bg-pink-50/90 text-pink-950"
          }`}
        >
          <Loader2
            className={`h-4 w-4 shrink-0 animate-spin ${
              streamStatus === "slow_ai" ? "text-amber-700" : "text-[#D82D8B]"
            }`}
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">
            {streamStatus === "slow_ai"
              ? t.shield.streamSlowAi
              : t.shield.streamAnalyzingAi}
          </span>
        </div>
      )}

      {/* Main Verdict Card */}
      <section className={`rounded-2xl border p-3.5 sm:p-5 ${verdictStyle.card}`}>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex max-w-full min-w-0 items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-bold sm:px-3.5 ${verdictStyle.badge}`}
          >
            <VerdictIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              {t.shield.verdictLabels[result.verdict]}
            </span>
          </span>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {speechSupported && (
              <button
                type="button"
                data-testid="tts-speak-button"
                aria-pressed={isSpeaking}
                onClick={handleToggleSpeech}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold whitespace-nowrap text-slate-900 shadow-2xs transition hover:bg-slate-50 sm:min-h-0 print:hidden"
              >
                {isSpeaking ? (
                  <>
                    <Square
                      className="h-3.5 w-3.5 shrink-0 text-rose-700"
                      aria-hidden="true"
                    />
                    <span>{t.shield.stopSpeakingBtn}</span>
                  </>
                ) : (
                  <>
                    <Volume2
                      className="h-3.5 w-3.5 shrink-0 text-[#D82D8B]"
                      aria-hidden="true"
                    />
                    <span>{t.shield.speakResultBtn}</span>
                  </>
                )}
              </button>
            )}

            <div className="rounded-xl bg-white/90 px-3 py-1.5 text-sm font-bold whitespace-nowrap text-slate-900 tabular-nums ring-1 ring-slate-200">
              {t.shield.riskScoreLabel}: {result.riskScore}/100
            </div>
          </div>
        </div>

        {/* AI Lift Diff Badge */}
        {aiLiftBadge && (
          <div
            data-testid="ai-lift-badge"
            className={`mt-3 inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
              aiLiftBadge.elevated
                ? "border-pink-300 bg-white text-pink-900 shadow-2xs"
                : "border-slate-200 bg-white/85 text-slate-700"
            }`}
          >
            <Sparkles
              className={`h-3.5 w-3.5 shrink-0 ${
                aiLiftBadge.elevated ? "text-[#D82D8B]" : "text-slate-500"
              }`}
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">{aiLiftBadge.text}</span>
          </div>
        )}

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
                  className="break-words"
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
          <p className="mt-1.5 text-base leading-7 font-medium break-words">
            {localizedExplanation}
          </p>
        </div>

        {/* Immediate Action Card right below explanation */}
        <ActionCard verdict={result.verdict} />

        {localizedTactics.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide opacity-80">
              {t.shield.tacticsHeading}
            </h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {localizedTactics.map((tactic) => (
                <span
                  key={tactic}
                  className="max-w-full rounded-lg bg-white/90 px-2.5 py-1 text-xs font-semibold break-words text-slate-800 ring-1 ring-slate-200"
                >
                  {tactic}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Similar Known Scam Scripts Card (optional, populated when available) */}
      {similarScripts.length > 0 && result.verdict !== "ALLOW" && (
        <section
          data-testid="similar-scripts-card"
          className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5 text-amber-950 shadow-xs sm:p-5"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-900">
            <FileText
              className="h-4 w-4 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <span>{t.shield.similarScriptsHeading}</span>
          </div>

          <ul className="mt-2.5 space-y-2">
            {similarScripts.map((script) => {
              const pct = formatSimilarityPct(script.similarity);
              return (
                <li
                  key={script.id}
                  className="rounded-xl border border-amber-200/90 bg-white p-3 text-xs leading-5 text-slate-800"
                >
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <span className="max-w-full rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold break-all text-amber-950">
                      {script.group}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-amber-800 tabular-nums">
                      {t.shield.similarScriptsMatchBadge.replace(
                        "{pct}",
                        String(pct)
                      )}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-6 break-words text-slate-700">
                    {script.snippet}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(localizedOcrSummary || result.extractedRecipientName) && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5 text-sky-950 sm:p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-sky-900">
            <FileText
              className="h-4 w-4 shrink-0 text-sky-700"
              aria-hidden="true"
            />
            <span>{t.shield.ocrContextHeading}</span>
          </div>
          {localizedOcrSummary && (
            <p className="mt-2 text-sm leading-6 break-words text-slate-800">
              {localizedOcrSummary}
            </p>
          )}
          {result.extractedRecipientName && (
            <p className="mt-1.5 text-xs break-words text-slate-700">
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
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
        <div className="flex items-center gap-2">
          <HelpCircle
            className="h-4 w-4 shrink-0 text-[#D82D8B]"
            aria-hidden="true"
          />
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
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-[#D82D8B]"
                />
                <span className="min-w-0 break-words">{question}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      {/* IOC Summary + Transparent Execution Badge + Escalation + Dossier */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
        {easyRead ? (
          <details
            data-testid="easy-read-technical-details"
            className="group rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
          >
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-bold text-slate-900">
              <span className="min-w-0 break-words">
                {t.shield.technicalDetailsSummary}
              </span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-slate-600 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="mt-3.5 border-t border-slate-200 pt-3.5">
              {technicalDetailsInner}
            </div>
          </details>
        ) : (
          technicalDetailsInner
        )}

        <div className="flex min-w-0 flex-wrap gap-2 pt-1 sm:gap-2.5 print:hidden">
          <button
            type="button"
            onClick={handleEscalate}
            disabled={isEscalating}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#D82D8B] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#A50064] disabled:opacity-60 sm:min-h-0"
          >
            {isEscalating ? (
              <>
                <Loader2
                  className="h-3.5 w-3.5 shrink-0 animate-spin"
                  aria-hidden="true"
                />
                <span>{t.shield.escalatingButton}</span>
              </>
            ) : (
              <>
                <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.shield.escalateButton}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadDossier}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 sm:min-h-0"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.shield.downloadDossier}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 sm:min-h-0"
          >
            <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
            <span className="min-w-0 break-words">{escalateFeedback.text}</span>
          </div>
        )}
      </section>
    </div>
  );
}
