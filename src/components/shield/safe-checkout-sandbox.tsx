"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { parseVietQrClientPreview } from "@/lib/client/qr-preview";
import { useLocale } from "@/lib/i18n/locale-store";
import type { AnalyzeApiResponse } from "@/components/shield/types";

interface SafeCheckoutSandboxProps {
  result: AnalyzeApiResponse;
  rawQrPayload: string;
  checkoutAmountVnd: number | null;
  allQuestionsChecked: boolean;
}

function formatVnd(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) {
    return "—";
  }
  return `${Math.round(amount).toLocaleString("vi-VN")} VND`;
}

export function SafeCheckoutSandbox({
  result,
  rawQrPayload,
  checkoutAmountVnd,
  allQuestionsChecked,
}: SafeCheckoutSandboxProps) {
  const { t } = useLocale();
  const [secondsLeft, setSecondsLeft] = useState(() =>
    result.verdict === "COOLING_OFF" ? 60 : 0
  );
  const [warnConfirmed, setWarnConfirmed] = useState(false);
  const [simulatedDone, setSimulatedDone] = useState(false);
  const [showFullAccount, setShowFullAccount] = useState(false);

  useEffect(() => {
    if (result.verdict !== "COOLING_OFF") {
      return;
    }

    const intervalId = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [result.verdict]);

  const qr = result.evidenceBundle.vietqr;
  const qrPreview = parseVietQrClientPreview(rawQrPayload);
  const hasValidQr = Boolean(qrPreview?.isValid || qr?.isValid);

  const bankShortName = qrPreview?.bankShortName ?? qr?.bankShortName ?? null;
  const bankName = qrPreview?.bankName ?? qr?.bankName ?? null;
  const bankBin = qrPreview?.bankBin ?? qr?.bankBin ?? null;
  const bankDisplay = bankName
    ? bankShortName
      ? `${bankShortName} · ${bankName}`
      : bankName
    : bankBin ?? "—";

  const serviceCode = qrPreview?.serviceCode ?? qr?.serviceCode ?? null;
  const serviceDisplay =
    serviceCode === "QRIBFTTC"
      ? t.shield.checkoutServiceCard
      : serviceCode === "QRIBFTTA"
        ? t.shield.checkoutServiceAccount
        : serviceCode ?? "—";

  const fullAccountNumber = qrPreview?.accountNumber ?? null;
  const maskedAccountDisplay =
    qrPreview?.accountMasked ?? qr?.accountDisplayMasked ?? "—";
  const displayedAccount =
    showFullAccount && fullAccountNumber
      ? fullAccountNumber
      : maskedAccountDisplay;

  const resolvedRecipientName =
    qrPreview?.merchantName ??
    qr?.merchantName ??
    result.extractedRecipientName ??
    null;

  const qrAmount = qrPreview?.amountVnd ?? qr?.amountVnd ?? null;
  const hasMismatch = Boolean(
    qr?.warnings.includes("AMOUNT_MISMATCH_QR_VS_CHECKOUT")
  );
  const effectiveDisplayAmount = checkoutAmountVnd ?? qrAmount;

  const canConfirm =
    result.verdict === "ALLOW" ||
    (result.verdict === "WARN" && warnConfirmed) ||
    (result.verdict === "COOLING_OFF" &&
      secondsLeft === 0 &&
      allQuestionsChecked);

  return (
    <section
      aria-labelledby="safe-checkout-heading"
      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5 print:break-inside-avoid"
    >
      <div className="min-w-0">
        <h2
          id="safe-checkout-heading"
          className="break-words text-base font-bold text-slate-900"
        >
          {t.shield.checkoutHeading}
        </h2>
        <p className="mt-0.5 break-words text-xs text-slate-600">
          {t.shield.checkoutSubheading}
        </p>
      </div>

      <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-2 sm:p-4">
        {hasValidQr ? (
          <>
            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">
                {t.shield.checkoutBankLabel}
              </span>
              <span className="mt-0.5 block font-bold break-words text-slate-900">
                {bankDisplay}
              </span>
            </div>

            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">
                {t.shield.checkoutServiceLabel}
              </span>
              <span className="mt-0.5 block font-semibold break-words text-slate-800">
                {serviceDisplay}
              </span>
            </div>

            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">
                {t.shield.checkoutAccountLabel}
              </span>
              <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-2">
                <span className="min-w-0 font-mono font-bold break-all text-slate-900">
                  {displayedAccount}
                </span>
                {fullAccountNumber && (
                  <button
                    type="button"
                    aria-pressed={showFullAccount}
                    onClick={() => setShowFullAccount((prev) => !prev)}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-0 sm:px-2"
                  >
                    {showFullAccount ? (
                      <>
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        <span>{t.shield.checkoutHideAccount}</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        <span>{t.shield.checkoutShowAccount}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">
                {t.shield.checkoutAmountLabel}
              </span>
              <span className="mt-0.5 block font-bold break-words text-slate-900 tabular-nums">
                {formatVnd(effectiveDisplayAmount)}
              </span>
            </div>

            <div className="min-w-0 sm:col-span-2">
              <span className="block text-xs font-medium text-slate-500">
                {t.shield.checkoutRecipientNameLabel}
              </span>
              {resolvedRecipientName ? (
                <span className="mt-0.5 block font-bold break-words text-slate-900">
                  {resolvedRecipientName}
                </span>
              ) : (
                <span className="mt-0.5 block text-xs leading-5 break-words text-slate-600">
                  {t.shield.checkoutNameMissingNote}
                </span>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">
                {t.shield.checkoutRecipientLabel}
              </span>
              <span className="mt-0.5 block font-bold break-words text-slate-900">
                {result.extractedRecipientName ??
                  qr?.accountDisplayMasked ??
                  t.shield.checkoutUnknownRecipient}
              </span>
            </div>

            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">
                {t.shield.checkoutAmountLabel}
              </span>
              <span className="mt-0.5 block font-bold break-words text-slate-900 tabular-nums">
                {formatVnd(effectiveDisplayAmount)}
              </span>
            </div>
          </>
        )}

        {qrAmount !== null && (
          <div className="min-w-0 break-words sm:col-span-2">
            <span className="text-xs font-medium text-slate-500">
              {t.shield.checkoutQrAmountLabel}:{" "}
            </span>
            <span className="text-xs font-bold text-slate-900">
              {formatVnd(qrAmount)}
            </span>
          </div>
        )}
      </div>

      {hasMismatch && (
        <div className="mt-3 flex min-w-0 items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{t.shield.checkoutMismatchAlert}</span>
        </div>
      )}

      {simulatedDone ? (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span>{t.shield.checkoutConfirmedTitle}</span>
          </div>
          <p className="mt-1 text-xs leading-5 text-emerald-900">
            {t.shield.checkoutConfirmedBody}
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {result.verdict === "WARN" && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-950">
              <input
                type="checkbox"
                checked={warnConfirmed}
                onChange={(e) => setWarnConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-700"
              />
              <span>{t.shield.checkoutWarnCheckbox}</span>
            </label>
          )}

          {result.verdict === "COOLING_OFF" && (
            <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50 p-3.5 text-orange-950">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold">
                  <Clock className="h-4 w-4 shrink-0 text-orange-700" aria-hidden="true" />
                  <span className="min-w-0 break-words">{t.shield.checkoutCoolingBanner}</span>
                </span>
                <span
                  data-testid="cooling-countdown"
                  className="shrink-0 rounded-lg bg-white px-2.5 py-1 font-mono text-sm font-bold text-orange-800 ring-1 ring-orange-200"
                >
                  {secondsLeft}s
                </span>
              </div>
              <p className="text-xs text-orange-900">
                {t.shield.checkoutCoolingQuestionsHint}
              </p>
            </div>
          )}

          {result.verdict === "BLOCK" && (
            <div className="flex min-w-0 items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-semibold text-rose-950">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
              <span className="min-w-0 break-words">{t.shield.checkoutBlockBanner}</span>
            </div>
          )}

          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => setSimulatedDone(true)}
            className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition ${
              result.verdict === "BLOCK"
                ? "cursor-not-allowed bg-rose-100 text-rose-800"
                : result.verdict === "ALLOW"
                  ? "bg-emerald-700 text-white hover:bg-emerald-800"
                  : "bg-[#D82D8B] text-white hover:bg-[#A50064] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            }`}
          >
            {result.verdict === "BLOCK" ? (
              <>
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>{t.shield.checkoutBlockButton}</span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>
                  {result.verdict === "ALLOW"
                    ? t.shield.checkoutAllowButton
                    : result.verdict === "WARN"
                      ? t.shield.checkoutWarnButton
                      : t.shield.checkoutCoolingButton}
                </span>
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
