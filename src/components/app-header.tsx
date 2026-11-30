"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Languages, Radar, ShieldCheck } from "lucide-react";
import { SUPPORTED_LOCALES } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/locale-store";

export function AppHeader() {
  const pathname = usePathname();
  const { locale, setLocale, t } = useLocale();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const isHome = pathname === "/";
  const isWorkspace = pathname?.startsWith("/workspace") ?? false;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1640px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-600"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-pink-700 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-base font-bold tracking-tight text-slate-900">
                {t.nav.brand}
              </span>
              <span className="block text-xs text-slate-500">
                {t.nav.tagline}
              </span>
            </span>
          </Link>
        </div>

        <nav
          aria-label="Primary"
          className="flex flex-wrap items-center gap-2"
        >
          <Link
            href="/"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              isHome
                ? "bg-pink-50 text-pink-800 ring-1 ring-pink-200"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>{t.nav.surface1}</span>
          </Link>

          <Link
            href="/workspace"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              isWorkspace
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Radar className="h-4 w-4" aria-hidden="true" />
            <span>{t.nav.surface2}</span>
          </Link>

          <div
            data-testid="locale-toggle"
            role="group"
            aria-label={t.nav.localeLabel}
            className="ml-1 inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          >
            <Languages
              className="mx-1.5 h-3.5 w-3.5 text-slate-500"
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
