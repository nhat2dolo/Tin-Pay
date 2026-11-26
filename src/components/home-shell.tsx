"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, ArrowRight, Info, ShieldCheck } from "lucide-react";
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
    <div className="space-y-6">
      {/* Header Hero + Sandbox Notice */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-pink-50 px-3 py-1 text-xs font-semibold text-pink-800 ring-1 ring-pink-200">
              {t.shield.heroBadge}
            </span>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {t.status.sliceTag}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <span>{t.home.actions.openWorkspace}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <a
              href="/api/health"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.home.actions.checkHealth}</span>
            </a>
          </div>
        </div>

        <h1 className="mt-4 max-w-4xl text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {t.shield.heroTitle}
        </h1>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600 sm:text-base">
          {t.shield.heroSubtitle}
        </p>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-xs leading-5 font-medium text-sky-950">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
          <span>{t.shield.sandboxBanner}</span>
        </div>
      </section>

      {/* Main 2-Column Shield Workbench */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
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

        <div className="space-y-6 lg:col-span-6">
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
            <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-bold text-slate-900">
                {t.shield.verdictEmptyTitle}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
                {t.shield.verdictEmptyBody}
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
