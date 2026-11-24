"use client";

import Link from "next/link";
import { ArrowLeft, Database, GitBranch, ListFilter } from "lucide-react";
import { useLocale } from "@/lib/i18n/locale-store";

export function WorkspaceShell() {
  const { t } = useLocale();

  const modules = [
    {
      title: t.workspace.modules.queueTitle,
      body: t.workspace.modules.queueBody,
      icon: ListFilter,
    },
    {
      title: t.workspace.modules.graphTitle,
      body: t.workspace.modules.graphBody,
      icon: GitBranch,
    },
    {
      title: t.workspace.modules.backtestTitle,
      body: t.workspace.modules.backtestBody,
      icon: Database,
    },
  ];

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
            {t.workspace.badge}
          </span>
          <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {t.status.sliceTag}
          </span>
        </div>

        <h1 className="mt-4 max-w-3xl text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {t.workspace.title}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
          {t.workspace.subtitle}
        </p>

        <div className="mt-6 rounded-xl border border-sky-200 bg-sky-50/80 p-4 text-sm text-sky-950">
          <p className="font-semibold">{t.workspace.skeletonNoticeTitle}</p>
          <p className="mt-1 leading-6 text-sky-900">
            {t.workspace.skeletonNoticeBody}
          </p>
        </div>

        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t.workspace.backToShield}</span>
          </Link>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">
          {t.workspace.modulesHeading}
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <article
                key={mod.title}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-center gap-2 text-slate-900">
                    <Icon
                      className="h-4 w-4 shrink-0 text-pink-700"
                      aria-hidden="true"
                    />
                    <h3 className="text-base font-semibold">{mod.title}</h3>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {mod.body}
                  </p>
                </div>
                <p className="mt-4 text-xs font-medium text-slate-500">
                  {t.status.notImplemented}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-slate-900 p-6 text-slate-100">
        <h2 className="text-base font-semibold">{t.workspace.loopTitle}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          {t.workspace.loopBody}
        </p>
      </section>
    </div>
  );
}
