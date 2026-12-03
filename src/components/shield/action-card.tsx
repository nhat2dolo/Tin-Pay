"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  OctagonAlert,
} from "lucide-react";
import type { VerdictLevel } from "@/lib/db/schema";
import { getDictionary, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/locale-store";

export interface ActionCardProps {
  verdict: VerdictLevel;
  localeOverride?: Locale;
}

export function getActionStepsForVerdict(
  verdict: VerdictLevel,
  locale: Locale
): {
  heading: string;
  badge: string;
  steps: string[];
} {
  const dict = getDictionary(locale).shield.actionCard;

  switch (verdict) {
    case "BLOCK":
      return {
        heading: dict.heading,
        badge: dict.BLOCK.badge,
        steps: [
          dict.BLOCK.step1,
          dict.BLOCK.step2,
          dict.BLOCK.step3,
          dict.BLOCK.step4,
        ],
      };
    case "COOLING_OFF":
      return {
        heading: dict.heading,
        badge: dict.COOLING_OFF.badge,
        steps: [
          dict.COOLING_OFF.step1,
          dict.COOLING_OFF.step2,
          dict.COOLING_OFF.step3,
          dict.COOLING_OFF.step4,
        ],
      };
    case "WARN":
      return {
        heading: dict.heading,
        badge: dict.WARN.badge,
        steps: [dict.WARN.step1, dict.WARN.step2, dict.WARN.step3],
      };
    case "ALLOW":
      return {
        heading: dict.heading,
        badge: dict.ALLOW.badge,
        steps: [dict.ALLOW.step1, dict.ALLOW.step2, dict.ALLOW.step3],
      };
  }
}

export function ActionCard({ verdict, localeOverride }: ActionCardProps) {
  const { locale: storeLocale } = useLocale();
  const effectiveLocale = localeOverride ?? storeLocale;
  const content = getActionStepsForVerdict(verdict, effectiveLocale);

  const palette =
    verdict === "BLOCK"
      ? {
          container: "border-rose-300 bg-white text-rose-950 ring-1 ring-rose-200/80",
          badge: "bg-rose-700 text-white",
          stepRow: "border-rose-200/90 bg-rose-50/60 text-slate-900",
          icon: OctagonAlert,
          iconColor: "text-rose-700",
        }
      : verdict === "COOLING_OFF"
        ? {
            container:
              "border-orange-300 bg-white text-orange-950 ring-1 ring-orange-200/80",
            badge: "bg-orange-600 text-white",
            stepRow: "border-orange-200/90 bg-orange-50/60 text-slate-900",
            icon: Clock,
            iconColor: "text-orange-700",
          }
        : verdict === "WARN"
          ? {
              container:
                "border-amber-300 bg-white text-amber-950 ring-1 ring-amber-200/80",
              badge: "bg-amber-600 text-white",
              stepRow: "border-amber-200/90 bg-amber-50/60 text-slate-900",
              icon: AlertTriangle,
              iconColor: "text-amber-700",
            }
          : {
              container:
                "border-emerald-300 bg-white text-emerald-950 ring-1 ring-emerald-200/80",
              badge: "bg-emerald-700 text-white",
              stepRow: "border-emerald-200/90 bg-emerald-50/60 text-slate-900",
              icon: CheckCircle2,
              iconColor: "text-emerald-700",
            };

  const ActionIcon = palette.icon;

  return (
    <div
      data-testid="shield-action-card"
      className={`mt-4 rounded-xl border p-3.5 shadow-2xs sm:p-4 ${palette.container}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ActionIcon
            className={`h-4 w-4 shrink-0 ${palette.iconColor}`}
            aria-hidden="true"
          />
          <h3 className="text-sm font-extrabold uppercase tracking-wide">
            {content.heading}
          </h3>
        </div>
        <span
          className={`inline-flex items-center rounded-lg px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${palette.badge}`}
        >
          {content.badge}
        </span>
      </div>

      <ol className="mt-2.5 space-y-2 text-sm leading-6 font-medium">
        {content.steps.map((step) => (
          <li
            key={step}
            className={`rounded-lg border px-3 py-2 break-words ${palette.stepRow}`}
          >
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}
