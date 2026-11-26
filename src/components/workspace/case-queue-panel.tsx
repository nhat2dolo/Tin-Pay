"use client";

import { useState } from "react";
import { CheckCircle2, Play, ShieldAlert } from "lucide-react";
import type { WorkspaceCaseWithIocs } from "@/lib/core/entity-graph";
import type { CaseStatus, VerdictLevel } from "@/lib/db/schema";
import { useLocale } from "@/lib/i18n/locale-store";

interface CaseQueuePanelProps {
  cases: readonly WorkspaceCaseWithIocs[];
  selectedCaseId: string | null;
  resolvingCaseId: string | null;
  onSelectAndBacktest: (caseId: string) => void;
  onResolveCase: (caseId: string) => void;
}

type QueueFilter = "all" | CaseStatus;

const VERDICT_BADGE_STYLE: Record<VerdictLevel, string> = {
  ALLOW: "bg-emerald-100 text-emerald-800 border-emerald-200",
  WARN: "bg-amber-100 text-amber-900 border-amber-200",
  COOLING_OFF: "bg-orange-100 text-orange-900 border-orange-200",
  BLOCK: "bg-rose-100 text-rose-900 border-rose-200",
};

const STATUS_BADGE_STYLE: Record<CaseStatus, string> = {
  escalated: "bg-rose-700 text-white",
  open: "bg-slate-800 text-white",
  resolved: "bg-slate-200 text-slate-700",
};

function formatShortTime(value: string | Date): string {
  const dt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function CaseQueuePanel({
  cases,
  selectedCaseId,
  resolvingCaseId,
  onSelectAndBacktest,
  onResolveCase,
}: CaseQueuePanelProps) {
  const { t } = useLocale();
  const [filter, setFilter] = useState<QueueFilter>("all");

  const filtered =
    filter === "all" ? cases : cases.filter((item) => item.status === filter);

  const filterOptions: Array<{ key: QueueFilter; label: string; count: number }> = [
    { key: "all", label: t.workspace.queueFilterAll, count: cases.length },
    {
      key: "escalated",
      label: t.workspace.queueFilterEscalated,
      count: cases.filter((c) => c.status === "escalated").length,
    },
    {
      key: "open",
      label: t.workspace.queueFilterOpen,
      count: cases.filter((c) => c.status === "open").length,
    },
    {
      key: "resolved",
      label: t.workspace.queueFilterResolved,
      count: cases.filter((c) => c.status === "resolved").length,
    },
  ];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-slate-700" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">
            {t.workspace.queueTitle}
          </h2>
        </div>

        <div className="flex flex-wrap gap-1">
          {filterOptions.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  active
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {opt.label}{" "}
                <span className="font-mono tabular-nums">({opt.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-1.5 text-xs text-slate-600">
        {t.workspace.queueSelectHint}
      </p>

      {filtered.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-600">
          {t.workspace.queueEmpty}
        </div>
      ) : (
        <div className="mt-3 max-h-[500px] space-y-2.5 overflow-y-auto pr-1">
          {filtered.map((item) => {
            const isSelected = selectedCaseId === item.id;
            const isResolving = resolvingCaseId === item.id;

            return (
              <article
                key={item.id}
                className={`rounded-lg border p-3 transition ${
                  isSelected
                    ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${STATUS_BADGE_STYLE[item.status]}`}
                    >
                      {t.workspace.queueStatusLabels[item.status]}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold ${VERDICT_BADGE_STYLE[item.verdict]}`}
                    >
                      {item.verdict} · {item.riskScore}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      #{item.id.slice(0, 8)}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {formatShortTime(item.createdAt)}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-800">
                  {item.maskedInputSummary}
                </p>

                {item.iocs.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {item.iocs.map((ioc) => (
                      <span
                        key={`${ioc.entityType}:${ioc.entityKey}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700"
                      >
                        <span className="font-mono text-[10px] font-bold uppercase text-slate-500">
                          {ioc.entityType}
                        </span>
                        <span className="font-mono font-semibold">
                          {ioc.entityDisplay}
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectAndBacktest(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>{t.workspace.queueProposeButton}</span>
                  </button>

                  {item.status !== "resolved" ? (
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => onResolveCase(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>{t.workspace.queueResolveButton}</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>{t.workspace.queueResolvedBadge}</span>
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
