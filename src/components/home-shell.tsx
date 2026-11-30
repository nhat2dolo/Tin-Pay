"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Info, ShieldCheck } from "lucide-react";
import type { DemoScenario } from "@/lib/client/demo-scenarios";
import { useLocale } from "@/lib/i18n/locale-store";
import { InputWorkbench } from "@/components/shield/input-workbench";
import { SafeCheckoutSandbox } from "@/components/shield/safe-checkout-sandbox";
import type {
  AnalyzeApiResponse,
  LocalImageState,
} from "@/components/shield/types";
import { VerdictPanel } from "@/components/shield/verdict-panel";

function parseUrlsField(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, 10);
}

export function HomeShell() {
  const { locale, t } = useLocale();

  const [rawQrPayload, setRawQrPayload] = useState("");
  const [chatText, setChatText] = useState("");
  const [urlsInput, setUrlsInput] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [imageState, setImageState] = useState<LocalImageState | null>(null);
  const [activeDemoId, setActiveDemoId] = useState<string | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<AnalyzeApiResponse | null>(null);
  const [scannedQrPayload, setScannedQrPayload] = useState("");
  const [scanSequence, setScanSequence] = useState(0);
  const [checkedQuestions, setCheckedQuestions] = useState<boolean[]>([
    false,
    false,
    false,
  ]);

  const handleSelectDemo = (scenario: DemoScenario) => {
    setActiveDemoId(scenario.id);
    setChatText(scenario.text);
    setRawQrPayload(scenario.rawQrPayload);
    setUrlsInput(scenario.urls.join("\n"));
    setAmountInput(String(scenario.amountVnd));
    setImageState(null);
    setFormError(null);
  };

  const handleReset = () => {
    setActiveDemoId(null);
    setRawQrPayload("");
    setChatText("");
    setUrlsInput("");
    setAmountInput("");
    setImageState(null);
    setFormError(null);
    setScanResult(null);
    setScannedQrPayload("");
    setCheckedQuestions([false, false, false]);
  };

  const handleScan = async () => {
    const urls = parseUrlsField(urlsInput);
    const hasContent =
      rawQrPayload.trim().length > 0 ||
      chatText.trim().length > 0 ||
      urls.length > 0 ||
      imageState !== null;

    if (!hasContent) {
      setFormError(t.shield.emptyInputError);
      return;
    }

    const parsedAmount = Number(amountInput);
    const amountVnd =
      amountInput.trim().length > 0 &&
      Number.isFinite(parsedAmount) &&
      parsedAmount >= 0
        ? Math.round(parsedAmount)
        : undefined;

    setFormError(null);
    setIsScanning(true);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          rawQrPayload: rawQrPayload.trim() || undefined,
          text: chatText.trim() || undefined,
          urls: urls.length > 0 ? urls : undefined,
          amountVnd,
          imageBase64: imageState?.imageBase64,
          imageMimeType: imageState?.imageMimeType,
          locale,
        }),
      });

      if (!response.ok) {
        if (response.status === 429) {
          const retryAfterRaw = response.headers.get("retry-after");
          const retrySeconds = Math.max(
            1,
            Number.parseInt(retryAfterRaw ?? "60", 10) || 60
          );
          setFormError(
            t.shield.rateLimitError.replace("{seconds}", String(retrySeconds))
          );
        } else if (response.status === 413) {
          setFormError(t.shield.imageTooLargeServerError);
        } else if (response.status >= 400 && response.status < 500) {
          setFormError(t.shield.badRequestError);
        } else {
          setFormError(t.shield.networkError);
        }
        return;
      }

      const data = (await response.json()) as AnalyzeApiResponse;
      setScanResult(data);
      setScannedQrPayload(rawQrPayload.trim());
      setScanSequence((seq) => seq + 1);
      setCheckedQuestions([false, false, false]);
    } catch {
      setFormError(t.shield.networkError);
    } finally {
      setIsScanning(false);
    }
  };

  const toggleQuestion = (index: number) => {
    setCheckedQuestions((prev) =>
      prev.map((val, idx) => (idx === index ? !val : val))
    );
  };

  const parsedCheckoutAmount = Number(amountInput);
  const checkoutAmountVnd =
    amountInput.trim().length > 0 &&
    Number.isFinite(parsedCheckoutAmount) &&
    parsedCheckoutAmount >= 0
      ? Math.round(parsedCheckoutAmount)
      : null;

  const allQuestionsChecked =
    checkedQuestions.length === 3 && checkedQuestions.every(Boolean);

  return (
    <div className="space-y-5">
      {/* Compact Header Bar + Sandbox Notice */}
      <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs sm:px-5 sm:py-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-pink-50 px-2.5 py-0.5 text-xs font-semibold text-pink-800 ring-1 ring-pink-200">
                {t.shield.heroBadge}
              </span>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {t.status.sliceTag}
              </span>
            </div>

            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {t.shield.heroTitle}
            </h1>
            <p className="max-w-5xl text-xs leading-5 text-slate-600 sm:text-sm">
              {t.shield.heroSubtitle}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 print:hidden">
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <span>{t.home.actions.openWorkspace}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-2 text-xs leading-5 font-medium text-sky-950">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
          <span>{t.shield.sandboxBanner}</span>
        </div>
      </section>

      {/* Main 2-Column Shield Workbench */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <InputWorkbench
            rawQrPayload={rawQrPayload}
            onRawQrPayloadChange={setRawQrPayload}
            chatText={chatText}
            onChatTextChange={setChatText}
            urlsInput={urlsInput}
            onUrlsInputChange={setUrlsInput}
            amountInput={amountInput}
            onAmountInputChange={setAmountInput}
            imageState={imageState}
            onImagePrepared={setImageState}
            activeDemoId={activeDemoId}
            onSelectDemo={handleSelectDemo}
            onScan={handleScan}
            onReset={handleReset}
            isScanning={isScanning}
            formError={formError}
          />
        </div>

        <div className="space-y-5 lg:col-span-7">
          {scanResult ? (
            <>
              <VerdictPanel
                key={`verdict-${scanSequence}`}
                result={scanResult}
                checkedQuestions={checkedQuestions}
                onToggleQuestion={toggleQuestion}
              />
              <SafeCheckoutSandbox
                key={`checkout-${scanSequence}`}
                result={scanResult}
                rawQrPayload={scannedQrPayload}
                checkoutAmountVnd={checkoutAmountVnd}
                allQuestionsChecked={allQuestionsChecked}
              />
            </>
          ) : (
            <div className="space-y-4">
              <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center shadow-xs">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-pink-50 text-pink-700 ring-1 ring-pink-200">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-3 text-base font-bold text-slate-900">
                  {t.shield.verdictEmptyTitle}
                </h2>
                <p className="mx-auto mt-1.5 max-w-lg text-sm leading-6 text-slate-600">
                  {t.shield.verdictEmptyBody}
                </p>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {t.home.verdictsHeading}
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                      <span className="text-xs font-bold text-emerald-950">
                        {t.home.verdicts.allowLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-slate-700">
                      {t.home.verdicts.allowDesc}
                    </p>
                  </div>

                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                      <span className="text-xs font-bold text-amber-950">
                        {t.home.verdicts.warnLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-slate-700">
                      {t.home.verdicts.warnDesc}
                    </p>
                  </div>

                  <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
                      <span className="text-xs font-bold text-orange-950">
                        {t.home.verdicts.coolingLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-slate-700">
                      {t.home.verdicts.coolingDesc}
                    </p>
                  </div>

                  <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                      <span className="text-xs font-bold text-rose-950">
                        {t.home.verdicts.blockLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-slate-700">
                      {t.home.verdicts.blockDesc}
                    </p>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
