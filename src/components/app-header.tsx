"use client";

import { useEffect, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Languages, Radar, ShieldCheck } from "lucide-react";
import { SUPPORTED_LOCALES } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/locale-store";

export const EASY_READ_STORAGE_KEY = "tinpay_easy_read";
export const EASY_READ_EVENT = "tinpay:easy-read-change";

function subscribeEasyRead(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === EASY_READ_STORAGE_KEY) {
      onStoreChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(EASY_READ_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(EASY_READ_EVENT, onStoreChange);
  };
}

function getClientEasyReadSnapshot(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return window.localStorage.getItem(EASY_READ_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getServerEasyReadSnapshot(): boolean {
  return false;
}

export function setEasyRead(enabled: boolean): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(EASY_READ_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore restricted storage errors in private/sandboxed browsing.
  }

  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("easy-read", enabled);
  }

  window.dispatchEvent(
    new CustomEvent(EASY_READ_EVENT, { detail: { enabled } })
  );
}

export function useEasyRead(): {
  easyRead: boolean;
  setEasyRead: (enabled: boolean) => void;
  toggleEasyRead: () => void;
} {
  const easyRead = useSyncExternalStore(
    subscribeEasyRead,
    getClientEasyReadSnapshot,
    getServerEasyReadSnapshot
  );

  return {
    easyRead,
    setEasyRead,
    toggleEasyRead: () => setEasyRead(!easyRead),
  };
}

export function AppHeader() {
  const pathname = usePathname();
  const { locale, setLocale, t } = useLocale();
  const { easyRead, toggleEasyRead } = useEasyRead();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    document.documentElement.classList.toggle("easy-read", easyRead);
  }, [easyRead]);

  const isHome = pathname === "/";
  const isWorkspace = pathname?.startsWith("/workspace") ?? false;

  return (
    <header className="sticky top-0 z-30 border-b border-pink-100 bg-white/95 shadow-[0_1px_8px_rgba(216,45,139,0.06)] backdrop-blur">
      <div
        aria-hidden="true"
        className="h-1 w-full bg-gradient-to-r from-[#A50064] via-[#D82D8B] to-[#FF6B7A]"
      />
      <div className="mx-auto flex w-full max-w-[1640px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:gap-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D82D8B]"
          >
            <Image
              src="/brand/tinpay-mark.png"
              alt="TinPay"
              width={38}
              height={38}
              unoptimized
              className="h-9 w-9 shrink-0 object-contain"
            />
            <span className="min-w-0">
              <span className="block truncate text-base font-bold tracking-tight text-slate-900">
                {t.nav.brand}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {t.nav.tagline}
              </span>
            </span>
          </Link>
        </div>

        <nav
          aria-label="Primary"
          className="flex flex-wrap items-center gap-1.5 sm:gap-2"
        >
          <Link
            href="/"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 sm:text-sm ${
              isHome
                ? "bg-[#D82D8B] text-white shadow-xs"
                : "text-slate-600 hover:bg-pink-50 hover:text-[#A50064]"
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.nav.surface1}</span>
          </Link>

          <Link
            href="/workspace"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 sm:text-sm ${
              isWorkspace
                ? "bg-[#D82D8B] text-white shadow-xs"
                : "text-slate-600 hover:bg-pink-50 hover:text-[#A50064]"
            }`}
          >
            <Radar className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.nav.surface2}</span>
          </Link>

          <button
            type="button"
            data-testid="easy-read-toggle"
            aria-pressed={easyRead}
            title={t.nav.easyReadTitle}
            onClick={toggleEasyRead}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              easyRead
                ? "border-[#D82D8B]/40 bg-pink-50 text-[#A50064] shadow-2xs ring-1 ring-pink-200"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-pink-50 hover:text-[#A50064]"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.nav.easyReadLabel}</span>
          </button>

          <div
            data-testid="locale-toggle"
            role="group"
            aria-label={t.nav.localeLabel}
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          >
            <Languages
              className="mx-1.5 h-3.5 w-3.5 shrink-0 text-slate-500"
              aria-hidden="true"
            />
            {SUPPORTED_LOCALES.map((code) => {
              const active = locale === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLocale(code)}
                  className={`rounded-md px-2 py-1 text-xs font-semibold uppercase transition ${
                    active
                      ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {code}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </header>
  );
}
