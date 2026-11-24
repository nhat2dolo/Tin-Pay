"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useLocale } from "@/lib/i18n/locale-store";
import type { AnalyzeApiResponse } from "@/components/shield/types";

interface SafeCheckoutSandboxProps {
  result: AnalyzeApiResponse;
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
  checkoutAmountVnd,
  allQuestionsChecked,
}: SafeCheckoutSandboxProps) {
  const { t } = useLocale();
  const [secondsLeft, setSecondsLeft] = useState(() =>
    result.verdict === "COOLING_OFF" ? 60 : 0
  );
  const [warnConfirmed, setWarnConfirmed] = useState(false);
  const [simulatedDone, setSimulatedDone] = useState(false);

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
  const qrAmount = qr?.amountVnd ?? null;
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
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 print:break-inside-avoid"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2
            id="safe-checkout-heading"
            className="text-base font-bold text-slate-900"
          >
            {t.shield.checkoutHeading}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            {t.shield.checkoutSubheading}
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700">
          SANDBOX
        </span>
      </div>

      <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
        <div>
          <span className="block text-xs font-medium text-slate-500">
            {t.shield.checkoutRecipientLabel}
          </span>
          <span className="mt-0.5 block font-bold text-slate-900">
            {qr?.accountDisplayMasked ?? t.shield.checkoutUnknownRecipient}
          </span>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-500">
            {t.shield.checkoutAmountLabel}
          </span>
          <span className="mt-0.5 block font-bold text-slate-900">
            {formatVnd(effectiveDisplayAmount)}
          </span>
        </div>

        {qrAmount !== null && (
          <div className="sm:col-span-2">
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
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.shield.checkoutMismatchAlert}</span>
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
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold">
                  <Clock className="h-4 w-4 text-orange-700" aria-hidden="true" />
                  <span>{t.shield.checkoutCoolingBanner}</span>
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
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-semibold text-rose-950">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
              <span>{t.shield.checkoutBlockBanner}</span>
            </div>
          )}

          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => setSimulatedDone(true)}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition ${
              result.verdict === "BLOCK"
                ? "cursor-not-allowed bg-rose-100 text-rose-800"
                : result.verdict === "ALLOW"
                  ? "bg-emerald-700 text-white hover:bg-emerald-800"
                  : "bg-slate-900 text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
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
