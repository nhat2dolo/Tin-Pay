"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Play, Search, ShieldAlert } from "lucide-react";
import type { WorkspaceCaseWithIocs } from "@/lib/core/entity-graph";
import type { CaseStatus, VerdictLevel } from "@/lib/db/schema";
import { useLocale } from "@/lib/i18n/locale-store";

interface CaseQueuePanelProps {
  cases: readonly WorkspaceCaseWithIocs[];
  selectedCaseId: string | null;
  resolvingCaseId: string | null;
  embedded?: boolean;
  onSelectAndBacktest: (caseId: string) => void;
  onResolveCase: (caseId: string) => void;
}

type QueueFilter = "all" | CaseStatus;
type VerdictFilter = "all" | VerdictLevel;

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
  embedded = false,
  onSelectAndBacktest,
  onResolveCase,
}: CaseQueuePanelProps) {
  const { t } = useLocale();
  const [statusFilter, setStatusFilter] = useState<QueueFilter>("all");
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return cases.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }
      if (verdictFilter !== "all" && item.verdict !== verdictFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      if (item.id.toLowerCase().includes(query)) return true;
      if (item.maskedInputSummary.toLowerCase().includes(query)) return true;
      return item.iocs.some(
        (ioc) =>
          ioc.entityDisplay.toLowerCase().includes(query) ||
          ioc.entityType.toLowerCase().includes(query)
      );
    });
  }, [cases, searchQuery, statusFilter, verdictFilter]);

  const filterOptions: Array<{
    key: QueueFilter;
    label: string;
    count: number;
  }> = [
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

  const content = (
    <>
      {!embedded && (
        <div className="mb-2 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-slate-700" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">
            {t.workspace.queueTitle}
          </h2>
        </div>
      )}

      {/* 1-Row Enterprise Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.workspace.queueSearchPlaceholder}
            aria-label={t.workspace.queueSearchPlaceholder}
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap gap-1">
            {filterOptions.map((opt) => {
              const active = statusFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setStatusFilter(opt.key)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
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

          <select
            value={verdictFilter}
            onChange={(e) => setVerdictFilter(e.target.value as VerdictFilter)}
            aria-label={t.workspace.queueVerdictFilterAll}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">{t.workspace.queueVerdictFilterAll}</option>
            <option value="BLOCK">BLOCK</option>
            <option value="COOLING_OFF">COOLING_OFF</option>
            <option value="WARN">WARN</option>
            <option value="ALLOW">ALLOW</option>
          </select>
        </div>
      </div>

      <p className="mt-1.5 text-xs text-slate-500">
        {t.workspace.queueSelectHint}
      </p>

      {filtered.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
          {t.workspace.queueEmpty}
        </div>
      ) : (
        <div className="mt-3 max-h-[540px] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-2.5 py-2 whitespace-nowrap">
                  {t.workspace.queueColStatus}
                </th>
                <th className="px-2.5 py-2 whitespace-nowrap">
                  {t.workspace.queueColRisk}
                </th>
                <th className="px-2.5 py-2">
                  {t.workspace.queueColCaseSummary}
                </th>
                <th className="px-2.5 py-2">{t.workspace.queueColIocs}</th>
                <th className="px-2.5 py-2 whitespace-nowrap">
                  {t.workspace.queueColTime}
                </th>
                <th className="px-2.5 py-2 text-right whitespace-nowrap">
                  {t.workspace.queueColActions}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filtered.map((item) => {
                const isSelected = selectedCaseId === item.id;
                const isResolving = resolvingCaseId === item.id;

                return (
                  <tr
                    key={item.id}
                    className={`align-top transition ${
                      isSelected
                        ? "bg-slate-100/90 ring-1 ring-inset ring-slate-900/20"
                        : "hover:bg-slate-50/80"
                    }`}
                  >
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${STATUS_BADGE_STYLE[item.status]}`}
                      >
                        {t.workspace.queueStatusLabels[item.status]}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${VERDICT_BADGE_STYLE[item.verdict]}`}
                      >
                        {item.verdict} · {item.riskScore}
                      </span>
                    </td>
                    <td className="min-w-[200px] max-w-[300px] px-2.5 py-2.5">
                      <span className="block font-mono text-[11px] font-semibold text-slate-500">
                        #{item.id.slice(0, 8)}
                      </span>
                      <p className="mt-0.5 line-clamp-2 leading-4 text-slate-800">
                        {item.maskedInputSummary}
                      </p>
                    </td>
                    <td className="min-w-[140px] max-w-[220px] px-2.5 py-2.5">
                      {item.iocs.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {item.iocs.slice(0, 3).map((ioc) => (
                            <span
                              key={`${ioc.entityType}:${ioc.entityKey}`}
                              className="inline-flex max-w-full items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700"
                            >
                              <span className="font-mono font-bold uppercase text-slate-500">
                                {ioc.entityType}
                              </span>
                              <span className="truncate font-mono font-semibold">
                                {ioc.entityDisplay}
                              </span>
                            </span>
                          ))}
                          {item.iocs.length > 3 && (
                            <span className="font-mono text-[10px] text-slate-500">
                              +{item.iocs.length - 3}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 font-mono text-[11px] whitespace-nowrap text-slate-500 tabular-nums">
                      {formatShortTime(item.createdAt)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectAndBacktest(item.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-800"
                        >
                          <Play className="h-3 w-3" aria-hidden="true" />
                          <span>{t.workspace.queueActionBacktestShort}</span>
                        </button>

                        {item.status !== "resolved" ? (
                          <button
                            type="button"
                            disabled={isResolving}
                            onClick={() => onResolveCase(item.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>{t.workspace.queueActionResolveShort}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1 text-[11px] font-semibold text-slate-400">
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>{t.workspace.queueResolvedBadge}</span>
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div>{content}</div>;
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      {content}
    </section>
  );
}
