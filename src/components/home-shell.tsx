"use client";

import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  Cpu,
  Layers,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useLocale } from "@/lib/i18n/locale-store";

export function HomeShell() {
  const { t } = useLocale();

  const verdictCards = [
    {
      label: t.home.verdicts.allowLabel,
      desc: t.home.verdicts.allowDesc,
      style: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
      icon: ShieldCheck,
    },
    {
      label: t.home.verdicts.warnLabel,
      desc: t.home.verdicts.warnDesc,
      style: "border-amber-200 bg-amber-50/70 text-amber-950",
      icon: AlertTriangle,
    },
    {
      label: t.home.verdicts.coolingLabel,
      desc: t.home.verdicts.coolingDesc,
      style: "border-orange-200 bg-orange-50/70 text-orange-950",
      icon: Clock,
    },
    {
      label: t.home.verdicts.blockLabel,
      desc: t.home.verdicts.blockDesc,
      style: "border-rose-200 bg-rose-50/70 text-rose-950",
      icon: ShieldAlert,
    },
  ];

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-pink-50 px-3 py-1 text-xs font-semibold text-pink-800 ring-1 ring-pink-200">
            {t.home.badge}
          </span>
          <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {t.status.sliceTag}
          </span>
        </div>

        <h1 className="mt-4 max-w-3xl text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {t.home.title}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
          {t.home.subtitle}
        </p>

        <div className="mt-6 rounded-xl border border-sky-200 bg-sky-50/80 p-4 text-sm text-sky-950">
          <p className="font-semibold">{t.home.skeletonNoticeTitle}</p>
          <p className="mt-1 leading-6 text-sky-900">
            {t.home.skeletonNoticeBody}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/workspace"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            <span>{t.home.actions.openWorkspace}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <a
            href="/api/health"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Activity className="h-4 w-4" aria-hidden="true" />
            <span>{t.home.actions.checkHealth}</span>
          </a>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">
          {t.home.blindSpotsHeading}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900">
              {t.home.blindSpots.zeroDayTitle}
            </h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {t.home.blindSpots.zeroDayBody}
            </p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900">
              {t.home.blindSpots.offAppTitle}
            </h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {t.home.blindSpots.offAppBody}
            </p>
          </article>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">
          {t.home.pipelineHeading}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2 text-slate-900">
              <Layers className="h-4 w-4 text-pink-700" aria-hidden="true" />
              <h3 className="text-base font-semibold">{t.home.tier1Title}</h3>
            </div>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {t.home.tier1Body}
            </p>
            <p className="mt-3 text-xs font-medium text-slate-500">
              {t.status.notImplemented}
            </p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2 text-slate-900">
              <Cpu className="h-4 w-4 text-pink-700" aria-hidden="true" />
              <h3 className="text-base font-semibold">{t.home.tier2Title}</h3>
            </div>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {t.home.tier2Body}
            </p>
            <p className="mt-3 text-xs font-medium text-slate-500">
              {t.status.notImplemented}
            </p>
          </article>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">
          {t.home.verdictsHeading}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {verdictCards.map((card) => {
            const Icon = card.icon;
            return (
              <article
                key={card.label}
                className={`rounded-2xl border p-4 ${card.style}`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="text-sm">{card.label}</span>
                </div>
                <p className="mt-2 text-xs leading-5 opacity-90">{card.desc}</p>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
