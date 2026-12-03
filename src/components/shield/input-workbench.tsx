"use client";

import { useRef, useState } from "react";
import {
  FileImage,
  Link2,
  Loader2,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { DEMO_SCENARIOS, type DemoScenario } from "@/lib/client/demo-scenarios";
import {
  ImagePreparationError,
  prepareQrAndCompressedImage,
} from "@/lib/client/qr-and-image";
import { useLocale } from "@/lib/i18n/locale-store";
import type { LocalImageState } from "@/components/shield/types";

interface InputWorkbenchProps {
  rawQrPayload: string;
  onRawQrPayloadChange: (value: string) => void;
  chatText: string;
  onChatTextChange: (value: string) => void;
  urlsInput: string;
  onUrlsInputChange: (value: string) => void;
  amountInput: string;
  onAmountInputChange: (value: string) => void;
  imageState: LocalImageState | null;
  onImagePrepared: (state: LocalImageState | null) => void;
  activeDemoId: string | null;
  onSelectDemo: (scenario: DemoScenario) => void;
  onScan: () => void;
  onReset: () => void;
  isScanning: boolean;
  formError: string | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function InputWorkbench({
  rawQrPayload,
  onRawQrPayloadChange,
  chatText,
  onChatTextChange,
  urlsInput,
  onUrlsInputChange,
  amountInput,
  onAmountInputChange,
  imageState,
  onImagePrepared,
  activeDemoId,
  onSelectDemo,
  onScan,
  onReset,
  isScanning,
  formError,
}: InputWorkbenchProps) {
  const { locale, t } = useLocale();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [qrStatusNotice, setQrStatusNotice] = useState<string | null>(null);

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImageError(null);
    setQrStatusNotice(null);
    setIsPreparingImage(true);

    try {
      const prepared = await prepareQrAndCompressedImage(file);
      onImagePrepared({
        fileName: file.name,
        originalBytes: prepared.originalBytes,
        compressedBytes: prepared.compressedBytes,
        width: prepared.width,
        height: prepared.height,
        qrDecodedFromOriginal: prepared.qrDecodedFromOriginal,
        imageBase64: prepared.imageBase64,
        imageMimeType: prepared.imageMimeType,
      });

      if (prepared.rawQrPayload) {
        onRawQrPayloadChange(prepared.rawQrPayload);
        setQrStatusNotice(t.shield.qrFromOriginalOk);
      } else {
        setQrStatusNotice(t.shield.qrNotFoundInImage);
      }
    } catch (err) {
      onImagePrepared(null);
      if (err instanceof ImagePreparationError) {
        setImageError(t.shield.imageErrors[err.code]);
      } else {
        setImageError(t.shield.imageErrors.GENERIC);
      }
    } finally {
      setIsPreparingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const clearImage = () => {
    onImagePrepared(null);
    setImageError(null);
    setQrStatusNotice(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 print:hidden">
      {/* 5 Demo Scenarios */}
      <section aria-labelledby="demo-scenarios-heading" className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#D82D8B]" aria-hidden="true" />
          <h2
            id="demo-scenarios-heading"
            className="text-sm font-bold text-slate-900"
          >
            {t.shield.demoHeading}
          </h2>
        </div>
        <p className="text-xs text-slate-600">{t.shield.demoHint}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {DEMO_SCENARIOS.map((scenario) => {
            const active = activeDemoId === scenario.id;
            const badgeStyle =
              scenario.expectedBadge === "BLOCK"
                ? "bg-rose-100 text-rose-800"
                : scenario.expectedBadge === "COOLING_OFF"
                  ? "bg-orange-100 text-orange-800"
                  : scenario.expectedBadge === "WARN"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-100 text-emerald-800";

            return (
              <button
                key={scenario.id}
                type="button"
                onClick={() => {
                  setImageError(null);
                  setQrStatusNotice(null);
                  onSelectDemo(scenario);
                }}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  active
                    ? "border-[#D82D8B] bg-pink-50/70 ring-1 ring-[#D82D8B]"
                    : "border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-white"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    {locale === "en" ? scenario.titleEn : scenario.titleVi}
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${badgeStyle}`}
                  >
                    {scenario.expectedBadge}
                  </span>
                </div>
                <span className="mt-1 text-xs leading-4 text-slate-600">
                  {locale === "en" ? scenario.summaryEn : scenario.summaryVi}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* Screenshot Upload (QR-first before <600KB compression) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="screenshot-upload"
            className="flex items-center gap-2 text-sm font-semibold text-slate-900"
          >
            <FileImage className="h-4 w-4 text-[#D82D8B]" aria-hidden="true" />
            <span>{t.shield.uploadHeading}</span>
          </label>
          {imageState && (
            <button
              type="button"
              onClick={clearImage}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.shield.uploadClear}</span>
            </button>
          )}
        </div>

        <label
          htmlFor="screenshot-upload"
          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center transition hover:border-pink-500 hover:bg-pink-50/30"
        >
          {isPreparingImage ? (
            <div className="flex items-center gap-2 text-sm font-medium text-pink-800">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{t.shield.uploadProcessing}</span>
            </div>
          ) : (
            <>
              <Upload className="h-5 w-5 text-slate-500" aria-hidden="true" />
              <span className="mt-1.5 text-sm font-semibold text-slate-800">
                {t.shield.uploadPrompt}
              </span>
              <span className="mt-0.5 text-xs text-slate-500">
                {t.shield.uploadRules}
              </span>
            </>
          )}
          <input
            ref={fileInputRef}
            id="screenshot-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={isPreparingImage || isScanning}
            className="sr-only"
          />
        </label>

        {imageError && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
            {imageError}
          </p>
        )}

        {imageState && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">
                {imageState.fileName}
              </span>
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                {t.shield.compressedBadge}: {formatBytes(imageState.originalBytes)} →{" "}
                {formatBytes(imageState.compressedBytes)} ({imageState.width}×
                {imageState.height})
              </span>
            </div>
            {qrStatusNotice && (
              <p className="mt-1.5 font-medium text-slate-700">
                {qrStatusNotice}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Text / QR / URL / Amount Inputs */}
      <div className="space-y-4">
        <div>
          <label
            htmlFor="chat-text-input"
            className="block text-sm font-semibold text-slate-900"
          >
            {t.shield.chatTextLabel}
          </label>
          <textarea
            id="chat-text-input"
            rows={4}
            value={chatText}
            onChange={(e) => onChatTextChange(e.target.value)}
            placeholder={t.shield.chatTextPlaceholder}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#D82D8B] focus:outline-none focus:ring-1 focus:ring-[#D82D8B]"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="url-input"
              className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"
            >
              <Link2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>{t.shield.urlLabel}</span>
            </label>
            <input
              id="url-input"
              type="text"
              value={urlsInput}
              onChange={(e) => onUrlsInputChange(e.target.value)}
              placeholder={t.shield.urlPlaceholder}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#D82D8B] focus:outline-none focus:ring-1 focus:ring-[#D82D8B]"
            />
          </div>

          <div>
            <label
              htmlFor="amount-input"
              className="block text-sm font-semibold text-slate-900"
            >
              {t.shield.amountLabel}
            </label>
            <input
              id="amount-input"
              type="number"
              min={0}
              step={1000}
              value={amountInput}
              onChange={(e) => onAmountInputChange(e.target.value)}
              placeholder={t.shield.amountPlaceholder}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#D82D8B] focus:outline-none focus:ring-1 focus:ring-[#D82D8B]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="raw-qr-input"
            className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"
          >
            <QrCode className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span>{t.shield.rawQrLabel}</span>
          </label>
          <textarea
            id="raw-qr-input"
            rows={2}
            value={rawQrPayload}
            onChange={(e) => onRawQrPayloadChange(e.target.value)}
            placeholder={t.shield.rawQrPlaceholder}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#D82D8B] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#D82D8B]"
          />
        </div>
      </div>

      {formError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
        >
          {formError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onScan}
          disabled={isScanning || isPreparingImage}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#A50064] to-[#D82D8B] px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:from-[#8C0055] hover:to-[#C02078] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isScanning ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{t.shield.scanningButton}</span>
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{t.shield.scanButton}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            clearImage();
            onReset();
          }}
          disabled={isScanning}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>{t.shield.resetButton}</span>
        </button>
      </div>
    </div>
  );
}
