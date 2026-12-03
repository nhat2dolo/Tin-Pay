"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Database,
  Loader2,
  LogIn,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { OpsSession } from "@/lib/core/ops-session";
import type { RuleAction, RulePatternType } from "@/lib/db/schema";
import { useLocale } from "@/lib/i18n/locale-store";
import { CaseQueuePanel } from "@/components/workspace/case-queue-panel";
import {
  CustomRuleSimulatorCard,
  RuleBacktestPanel,
  RulesLifecycleCard,
} from "@/components/workspace/rule-backtest-panel";
import type {
  WorkspaceApproveResponse,
  WorkspaceBacktestResponse,
  WorkspaceEvaluatedCandidate,
  WorkspaceOverviewResponse,
  WorkspaceRuleItem,
  WorkspaceSessionResponse,
} from "@/components/workspace/types";

const EntityGraphPanel = dynamic(
  () =>
    import("@/components/workspace/entity-graph-panel").then(
      (m) => m.EntityGraphPanel
    ),
  { ssr: false }
);

const POLL_INTERVAL_MS = 5_000;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes Neon Free Tier guard

export function WorkspaceShell() {
  const { locale, t } = useLocale();

  const [sessionReady, setSessionReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [sessionInfo, setSessionInfo] = useState<OpsSession | null>(null);
  const [passcodeRequired, setPasscodeRequired] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [overview, setOverview] = useState<WorkspaceOverviewResponse | null>(
    null
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [idlePaused, setIdlePaused] = useState(false);
  const [isDocumentHidden, setIsDocumentHidden] = useState(false);

  const [isSeeding, setIsSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [approvedBanner, setApprovedBanner] = useState<{
    ruleName: string;
    newlyCaughtScams: number;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [backtestResult, setBacktestResult] =
    useState<WorkspaceBacktestResponse | null>(null);
  const [isRunningBacktest, setIsRunningBacktest] = useState(false);
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  const [archivingRuleId, setArchivingRuleId] = useState<string | null>(null);
  const [resolvingCaseId, setResolvingCaseId] = useState<string | null>(null);
  const [resolvingCampaignId, setResolvingCampaignId] = useState<string | null>(
    null
  );

  const [customPatternType, setCustomPatternType] =
    useState<RulePatternType>("bank_bin");
  const [customPatternValue, setCustomPatternValue] = useState("970422");
  const [customAction, setCustomAction] = useState<RuleAction>("BLOCK");
  const [customRuleName, setCustomRuleName] = useState("");
  const [leftOpsTab, setLeftOpsTab] = useState<"cases" | "rules">("cases");
  const [rightBacktestTab, setRightBacktestTab] = useState<
    "results" | "custom"
  >("results");

  const inFlightOverviewRef = useRef(false);
  const lastActivityAtRef = useRef<number>(0);
  const backtestSectionRef = useRef<HTMLDivElement | null>(null);

  const touchActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now();
  }, []);

  const scrollToBacktest = useCallback(() => {
    backtestSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, []);

  const loadOverview = useCallback(
    async (options?: { silent?: boolean }) => {
      if (inFlightOverviewRef.current) return;
      inFlightOverviewRef.current = true;
      if (!options?.silent) {
        setIsRefreshing(true);
      }

      try {
        const res = await fetch("/api/workspace/overview", {
          cache: "no-store",
        });
        if (res.status === 401) {
          setAuthenticated(false);
          setSessionInfo(null);
          setOverview(null);
          setErrorBanner(t.workspace.errors.unauthorized);
          return;
        }
        if (res.status === 429) {
          setErrorBanner(t.workspace.errors.rateLimited);
          return;
        }
        if (!res.ok) {
          setErrorBanner(t.workspace.errors.network);
          return;
        }

        const data = (await res.json()) as WorkspaceOverviewResponse;
        setOverview(data);
        setErrorBanner(null);
      } catch {
        setErrorBanner(t.workspace.errors.network);
      } finally {
        inFlightOverviewRef.current = false;
        setIsRefreshing(false);
      }
    },
    [
      t.workspace.errors.network,
      t.workspace.errors.rateLimited,
      t.workspace.errors.unauthorized,
    ]
  );

  // Check lightweight session cookie on mount (0 DB query)
  useEffect(() => {
    let cancelled = false;
    lastActivityAtRef.current = Date.now();

    void (async () => {
      try {
        const res = await fetch("/api/workspace/session", {
          cache: "no-store",
        });
        const data = (await res.json()) as WorkspaceSessionResponse;
        if (cancelled) return;
        setAuthenticated(data.authenticated);
        setSessionInfo(data.session);
        setPasscodeRequired(Boolean(data.passcodeRequired));
        setSessionReady(true);

        if (data.authenticated) {
          await loadOverview();
        }
      } catch {
        if (!cancelled) {
          setSessionReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadOverview]);

  // Neon Compute Guard: visibilitychange + user activity + 5s bounded polling + 10m idle cutoff
  useEffect(() => {
    if (!authenticated) return;

    const handleActivity = () => {
      lastActivityAtRef.current = Date.now();
    };

    const handleVisibility = () => {
      const hidden = document.visibilityState !== "visible";
      setIsDocumentHidden(hidden);
      if (!hidden && !isPaused && !idlePaused) {
        lastActivityAtRef.current = Date.now();
        void loadOverview({ silent: true });
      }
    };

    window.addEventListener("pointerdown", handleActivity);
    window.addEventListener("keydown", handleActivity);
    window.addEventListener("wheel", handleActivity, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);

    if (isPaused || idlePaused) {
      return () => {
        window.removeEventListener("pointerdown", handleActivity);
        window.removeEventListener("keydown", handleActivity);
        window.removeEventListener("wheel", handleActivity);
        document.removeEventListener("visibilitychange", handleVisibility);
      };
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }
      if (Date.now() - lastActivityAtRef.current >= IDLE_TIMEOUT_MS) {
        setIdlePaused(true);
        return;
      }
      void loadOverview({ silent: true });
    }, POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", handleActivity);
      window.removeEventListener("keydown", handleActivity);
      window.removeEventListener("wheel", handleActivity);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [authenticated, isPaused, idlePaused, loadOverview]);

  const handleSignIn = async (event?: FormEvent) => {
    event?.preventDefault();
    touchActivity();
    if (passcodeRequired && passcodeInput.trim().length === 0) {
      setErrorBanner(t.workspace.errors.invalidPasscode);
      return;
    }
    setIsSigningIn(true);
    setErrorBanner(null);

    try {
      const payloadBody: { analystName: string; passcode?: string } = {
        analystName: "Fraud Ops Analyst",
      };
      if (passcodeRequired) {
        payloadBody.passcode = passcodeInput;
      }

      const res = await fetch("/api/workspace/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadBody),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        if (errBody.error === "INVALID_PASSCODE" || res.status === 401) {
          setErrorBanner(t.workspace.errors.invalidPasscode);
        } else if (
          errBody.error === "OPS_ACCESS_CODE_UNCONFIGURED" ||
          errBody.error === "SESSION_SECRET_UNCONFIGURED" ||
          res.status === 503
        ) {
          setErrorBanner(t.workspace.errors.passcodeUnconfigured);
        } else if (res.status === 429) {
          setErrorBanner(t.workspace.errors.rateLimited);
        } else {
          setErrorBanner(t.workspace.errors.network);
        }
        return;
      }
      const data = (await res.json()) as WorkspaceSessionResponse;
      setAuthenticated(data.authenticated);
      setSessionInfo(data.session);
      setPasscodeInput("");
      setIsPaused(false);
      setIdlePaused(false);
      await loadOverview();
    } catch {
      setErrorBanner(t.workspace.errors.network);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    touchActivity();
    await fetch("/api/workspace/session", { method: "DELETE" }).catch(() => {});
    setAuthenticated(false);
    setSessionInfo(null);
    setPasscodeInput("");
    setOverview(null);
    setBacktestResult(null);
    setSelectedCaseId(null);
    setApprovedBanner(null);
    setSeedMessage(null);
  };

  const handleSeed = async () => {
    touchActivity();
    setIsSeeding(true);
    setSeedMessage(null);
    setErrorBanner(null);

    try {
      const res = await fetch("/api/workspace/seed", { method: "POST" });
      if (res.status === 401) {
        setAuthenticated(false);
        setErrorBanner(t.workspace.errors.unauthorized);
        return;
      }
      if (!res.ok) {
        setErrorBanner(t.workspace.errors.network);
        return;
      }
      setSeedMessage(t.workspace.seedSuccess);
      await loadOverview();
    } catch {
      setErrorBanner(t.workspace.errors.network);
    } finally {
      setIsSeeding(false);
    }
  };

  const handleSelectAndBacktestCase = async (caseId: string) => {
    touchActivity();
    setSelectedCaseId(caseId);
    setRightBacktestTab("results");
    setIsRunningBacktest(true);
    setErrorBanner(null);
    scrollToBacktest();

    try {
      const res = await fetch("/api/workspace/rules/backtest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, locale }),
      });
      if (res.status === 401) {
        setAuthenticated(false);
        setErrorBanner(t.workspace.errors.unauthorized);
        return;
      }
      if (!res.ok) {
        setErrorBanner(t.workspace.errors.network);
        return;
      }
      const data = (await res.json()) as WorkspaceBacktestResponse;
      setBacktestResult(data);
    } catch {
      setErrorBanner(t.workspace.errors.network);
    } finally {
      setIsRunningBacktest(false);
    }
  };

  const runCustomBacktest = async (params?: {
    patternType: RulePatternType;
    patternValue: string;
    action: RuleAction;
    name: string;
  }) => {
    touchActivity();
    const pt = params?.patternType ?? customPatternType;
    const pv = (params?.patternValue ?? customPatternValue).trim();
    const act = params?.action ?? customAction;
    const rn = (params?.name ?? customRuleName).trim();

    if (!pv) return;

    setSelectedCaseId(null);
    setRightBacktestTab("results");
    setIsRunningBacktest(true);
    setErrorBanner(null);
    scrollToBacktest();

    try {
      const res = await fetch("/api/workspace/rules/backtest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customRule: {
            patternType: pt,
            patternValue: pv,
            action: act,
            ...(rn ? { name: rn } : {}),
          },
          locale,
        }),
      });
      if (res.status === 401) {
        setAuthenticated(false);
        setErrorBanner(t.workspace.errors.unauthorized);
        return;
      }
      if (res.status === 400) {
        const errData = (await res.json()) as { error?: string };
        setErrorBanner(
          errData.error === "PATTERN_VALUE_TOO_SHORT"
            ? t.workspace.errors.shortKeyword
            : t.workspace.errors.validation
        );
        return;
      }
      if (!res.ok) {
        setErrorBanner(t.workspace.errors.network);
        return;
      }
      const data = (await res.json()) as WorkspaceBacktestResponse;
      setBacktestResult(data);
    } catch {
      setErrorBanner(t.workspace.errors.network);
    } finally {
      setIsRunningBacktest(false);
    }
  };

  const submitApproveRequest = async (params: {
    key: string;
    ruleId?: string;
    name: string;
    patternType: RulePatternType;
    patternValue: string;
    action: RuleAction;
    sourceCaseId?: string | null;
    confirmHighFalsePositive: boolean;
  }) => {
    touchActivity();
    setApprovingKey(params.key);
    setErrorBanner(null);

    try {
      const res = await fetch("/api/workspace/rules/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(params.ruleId ? { ruleId: params.ruleId } : {}),
          name: params.name,
          patternType: params.patternType,
          patternValue: params.patternValue,
          action: params.action,
          ...(params.sourceCaseId !== undefined
            ? { sourceCaseId: params.sourceCaseId }
            : {}),
          confirmHighFalsePositive: params.confirmHighFalsePositive,
        }),
      });

      if (res.status === 401) {
        setAuthenticated(false);
        setErrorBanner(t.workspace.errors.unauthorized);
        return;
      }
      if (res.status === 400) {
        const errData = (await res.json()) as { error?: string };
        if (errData.error === "HIGH_FALSE_POSITIVE_GUARD") {
          setErrorBanner(t.workspace.errors.highFprGuard);
        } else if (errData.error === "PATTERN_VALUE_TOO_SHORT") {
          setErrorBanner(t.workspace.errors.shortKeyword);
        } else if (
          errData.error === "RULE_TOO_BROAD" ||
          errData.error === "OFFICIAL_DOMAIN_PROTECTED" ||
          errData.error === "KEYWORD_MATCHES_OFFICIAL_DOMAIN" ||
          errData.error === "PATTERN_VALUE_TOO_GENERIC" ||
          errData.error === "SCAM_PATTERN_NOT_ENFORCEABLE" ||
          errData.error === "ACTION_TOO_STRICT_FOR_PATTERN"
        ) {
          setErrorBanner(t.workspace.errors.ruleUnsafe);
        } else {
          setErrorBanner(t.workspace.errors.validation);
        }
        return;
      }
      if (!res.ok) {
        setErrorBanner(t.workspace.errors.network);
        return;
      }

      const data = (await res.json()) as WorkspaceApproveResponse;
      setApprovedBanner({
        ruleName: data.rule.name,
        newlyCaughtScams: data.backtest.newlyCaughtScams,
      });
      await loadOverview();
    } catch {
      setErrorBanner(t.workspace.errors.network);
    } finally {
      setApprovingKey(null);
    }
  };

  const handleApproveCandidate = (
    cand: WorkspaceEvaluatedCandidate,
    confirmHighFalsePositive: boolean
  ) => {
    void submitApproveRequest({
      key: cand.id,
      name: cand.name,
      patternType: cand.patternType,
      patternValue: cand.patternValue,
      action: cand.action,
      sourceCaseId:
        cand.sourceType === "custom"
          ? null
          : (backtestResult?.caseId ?? selectedCaseId ?? null),
      confirmHighFalsePositive,
    });
  };

  const handleApproveExistingRule = (
    rule: WorkspaceRuleItem,
    confirmHighFalsePositive: boolean
  ) => {
    void submitApproveRequest({
      key: rule.id,
      ruleId: rule.id,
      name: rule.name,
      patternType: rule.patternType,
      patternValue: rule.patternValue,
      action: rule.action,
      sourceCaseId: rule.sourceCaseId,
      confirmHighFalsePositive,
    });
  };

  const handleBacktestExistingRule = (rule: WorkspaceRuleItem) => {
    setCustomPatternType(rule.patternType);
    setCustomPatternValue(rule.patternValue);
    setCustomAction(rule.action);
    setCustomRuleName(rule.name);
    void runCustomBacktest({
      patternType: rule.patternType,
      patternValue: rule.patternValue,
      action: rule.action,
      name: rule.name,
    });
  };

  const handleArchiveRule = async (ruleId: string) => {
    touchActivity();
    setArchivingRuleId(ruleId);
    setErrorBanner(null);

    try {
      const res = await fetch(`/api/workspace/rules/${ruleId}/archive`, {
        method: "POST",
      });
      if (res.status === 401) {
        setAuthenticated(false);
        setErrorBanner(t.workspace.errors.unauthorized);
        return;
      }
      if (!res.ok) {
        setErrorBanner(t.workspace.errors.network);
        return;
      }
      await loadOverview();
    } catch {
      setErrorBanner(t.workspace.errors.network);
    } finally {
      setArchivingRuleId(null);
    }
  };

  const handleResolveCase = async (caseId: string) => {
    touchActivity();
    setResolvingCaseId(caseId);
    setErrorBanner(null);

    try {
      const res = await fetch(`/api/workspace/cases/${caseId}/resolve`, {
        method: "POST",
      });
      if (res.status === 401) {
        setAuthenticated(false);
        setErrorBanner(t.workspace.errors.unauthorized);
        return;
      }
      if (!res.ok) {
        setErrorBanner(t.workspace.errors.network);
        return;
      }
      await loadOverview();
    } catch {
      setErrorBanner(t.workspace.errors.network);
    } finally {
      setResolvingCaseId(null);
    }
  };

  const handleResolveCampaign = async (campaignId: string, caseIds: string[]) => {
    touchActivity();
    if (caseIds.length === 0) return;
    setResolvingCampaignId(campaignId);
    setErrorBanner(null);

    try {
      const res = await fetch("/api/workspace/cases/resolve-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseIds: caseIds.slice(0, 20) }),
      });
      if (res.status === 401) {
        setAuthenticated(false);
        setErrorBanner(t.workspace.errors.unauthorized);
        return;
      }
      if (res.status === 429) {
        setErrorBanner(t.workspace.errors.rateLimited);
        return;
      }
      if (!res.ok) {
        setErrorBanner(t.workspace.errors.network);
        return;
      }
      await loadOverview();
    } catch {
      setErrorBanner(t.workspace.errors.network);
    } finally {
      setResolvingCampaignId(null);
    }
  };

  const syncStatusLabel = idlePaused
    ? t.workspace.syncIdlePaused
    : isPaused
      ? t.workspace.syncPaused
      : isDocumentHidden
        ? t.workspace.syncHidden
        : t.workspace.syncLive;

  return (
    <div className="space-y-4">
      {/* Tier 1: Unified Top Command Band */}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
        <div className="flex min-w-0 flex-col gap-3.5 sm:gap-4 lg:flex-row lg:items-start lg:justify-between">
          {/* Left: Title + Subtitle + Session & Sync Status */}
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {t.workspace.title}
            </h1>
            <p className="mt-1 max-w-3xl text-xs leading-5 break-words text-slate-600 sm:text-sm">
              {t.workspace.subtitle}
            </p>

            {authenticated && (
              <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-all">
                    {t.workspace.sessionActiveLabel}:{" "}
                    {sessionInfo?.sub ?? "Demo"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-slate-700">
                  <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{syncStatusLabel}</span>
                </span>
                {overview?.fetchedAt && (
                  <span className="font-mono text-slate-500 tabular-nums">
                    {t.workspace.lastSyncedLabel}:{" "}
                    {new Date(overview.fetchedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right: 5 Compact KPI Tiles + Action Buttons */}
          <div className="flex w-full min-w-0 flex-col gap-2.5 lg:w-auto lg:shrink-0 lg:items-end">
            {authenticated && overview && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-rose-600" />
                    <span className="font-mono text-xl font-bold text-rose-700 tabular-nums">
                      {overview.stats.escalatedCount}
                    </span>
                  </div>
                  <span className="mt-0.5 block text-[10px] leading-tight font-bold tracking-wide break-words text-slate-500 uppercase">
                    {t.workspace.statEscalated}
                  </span>
                </div>

                <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-slate-700" />
                    <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {overview.stats.openCount}
                    </span>
                  </div>
                  <span className="mt-0.5 block text-[10px] leading-tight font-bold tracking-wide break-words text-slate-500 uppercase">
                    {t.workspace.statOpen}
                  </span>
                </div>

                <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span className="font-mono text-xl font-bold text-amber-700 tabular-nums">
                      {overview.stats.hubIocCount}
                    </span>
                  </div>
                  <span className="mt-0.5 block text-[10px] leading-tight font-bold tracking-wide break-words text-slate-500 uppercase">
                    {t.workspace.statHubIocs}
                  </span>
                </div>

                <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" />
                    <span className="font-mono text-xl font-bold text-emerald-700 tabular-nums">
                      {overview.stats.activeRulesCount}
                    </span>
                  </div>
                  <span className="mt-0.5 block text-[10px] leading-tight font-bold tracking-wide break-words text-slate-500 uppercase">
                    {t.workspace.statActiveRules}
                  </span>
                </div>

                <div className="col-span-2 min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 sm:col-span-1">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-slate-400" />
                    <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {overview.stats.historicalTxCount}
                    </span>
                  </div>
                  <span className="mt-0.5 block text-[10px] leading-tight font-bold tracking-wide break-words text-slate-500 uppercase">
                    {t.workspace.statHistoricalTx}
                  </span>
                </div>
              </div>
            )}

            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs sm:gap-2">
              {authenticated && (
                <>
                  <button
                    type="button"
                    disabled={isSeeding}
                    onClick={handleSeed}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold whitespace-nowrap text-slate-800 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0"
                  >
                    {isSeeding ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Database className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isSeeding
                        ? t.workspace.seedingButton
                        : t.workspace.seedButton}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      touchActivity();
                      if (idlePaused) {
                        setIdlePaused(false);
                        setIsPaused(false);
                        void loadOverview();
                      } else {
                        setIsPaused((prev) => !prev);
                      }
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold whitespace-nowrap text-slate-800 hover:bg-slate-50 sm:min-h-0"
                  >
                    {isPaused || idlePaused ? (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.workspace.resumeSyncButton}</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.workspace.pauseSyncButton}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => {
                      touchActivity();
                      if (idlePaused) setIdlePaused(false);
                      void loadOverview();
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold whitespace-nowrap text-slate-800 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    <span>{t.workspace.refreshButton}</span>
                  </button>
                </>
              )}

              <Link
                href="/"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-50 sm:min-h-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.workspace.backToShield}</span>
              </Link>

              {authenticated && (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-100 sm:min-h-0"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.workspace.signOutButton}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {errorBanner && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900"
        >
          {errorBanner}
        </div>
      )}

      {seedMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{seedMessage}</span>
        </div>
      )}

      {approvedBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-3 text-emerald-950 sm:px-4">
          <div className="flex min-w-0 items-start gap-2.5 text-xs">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div className="min-w-0 break-words">
              <p className="font-bold">
                {t.workspace.approveSuccessTitle}: {approvedBanner.ruleName} (+
                {approvedBanner.newlyCaughtScams})
              </p>
              <p className="mt-0.5 text-emerald-900">
                {t.workspace.approveSuccessBody}
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800 sm:min-h-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.workspace.jumpToSurface1Button}</span>
          </Link>
        </div>
      )}

      {/* Auth Gate vs Authenticated Workbench */}
      {!sessionReady ? (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-xs font-semibold text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{t.workspace.loadingSession}</span>
        </div>
      ) : !authenticated ? (
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-8">
          <h2 className="text-base font-bold text-slate-900">
            {t.workspace.signInTitle}
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 break-words text-slate-600">
            {t.workspace.signInBody}
          </p>
          <form onSubmit={handleSignIn} className="mt-4 w-full max-w-sm space-y-3">
            {passcodeRequired && (
              <div>
                <label
                  htmlFor="ops-passcode"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t.workspace.signInPasscodeLabel}
                </label>
                <input
                  id="ops-passcode"
                  type="password"
                  autoComplete="current-password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder={t.workspace.signInPasscodePlaceholder}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none sm:text-sm"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={isSigningIn}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#A50064] to-[#D82D8B] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:from-[#8C0055] hover:to-[#C02078] disabled:opacity-60 sm:w-auto"
            >
              {isSigningIn ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{t.workspace.signingInButton}</span>
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {passcodeRequired
                      ? t.workspace.signInButtonWithPasscode
                      : t.workspace.signInButton}
                  </span>
                </>
              )}
            </button>
          </form>
        </section>
      ) : (
        <>
          {overview && overview.stats.historicalTxCount === 0 && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 sm:p-4">
              <div className="min-w-0 space-y-1 text-xs break-words">
                <p className="font-bold">{t.workspace.seedBannerTitle}</p>
                <p className="text-amber-900">{t.workspace.seedBannerBody}</p>
              </div>
              <button
                type="button"
                disabled={isSeeding}
                onClick={handleSeed}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#D82D8B] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#A50064] disabled:opacity-50 sm:min-h-0"
              >
                {isSeeding ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isSeeding
                    ? t.workspace.seedingButton
                    : t.workspace.seedButton}
                </span>
              </button>
            </section>
          )}

          {overview && (
            <>
              {/* Tier 2: CENTERED WIDE HERO — Fraud Entity Graph (12/12 Full Width) */}
              <EntityGraphPanel
                graph={overview.graph}
                rules={overview.rules}
                resolvingCaseId={resolvingCaseId}
                resolvingCampaignId={resolvingCampaignId}
                onResolveCase={handleResolveCase}
                onResolveCampaign={handleResolveCampaign}
                onSelectCaseForBacktest={handleSelectAndBacktestCase}
                onLoadIocIntoCustomBacktest={(preset) => {
                  setCustomPatternType(preset.patternType);
                  setCustomPatternValue(preset.patternValue);
                  setCustomRuleName(preset.name);
                  setCustomAction("BLOCK");
                  void runCustomBacktest({
                    patternType: preset.patternType,
                    patternValue: preset.patternValue,
                    action: "BLOCK",
                    name: preset.name,
                  });
                }}
              />

              {/* Tier 3: Full-Width Operations Deck (Left 7 cols Tables | Right 5 cols Backtest/Simulator) */}
              <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-12">
                {/* Left Column: High-Density Unified Operations Table */}
                <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5 xl:col-span-7">
                  <div
                    role="tablist"
                    className="mb-3 flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={leftOpsTab === "cases"}
                      onClick={() => setLeftOpsTab("cases")}
                      className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition sm:min-h-0 sm:flex-none ${
                        leftOpsTab === "cases"
                          ? "bg-[#D82D8B] text-white shadow-xs"
                          : "bg-slate-100 text-slate-700 hover:bg-pink-50 hover:text-[#A50064]"
                      }`}
                    >
                      <span>{t.workspace.opsTabCases}</span>
                      <span className="font-mono tabular-nums">
                        ({overview.cases.length})
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={leftOpsTab === "rules"}
                      onClick={() => setLeftOpsTab("rules")}
                      className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition sm:min-h-0 sm:flex-none ${
                        leftOpsTab === "rules"
                          ? "bg-[#D82D8B] text-white shadow-xs"
                          : "bg-slate-100 text-slate-700 hover:bg-pink-50 hover:text-[#A50064]"
                      }`}
                    >
                      <span>{t.workspace.opsTabRules}</span>
                      <span className="font-mono tabular-nums">
                        ({overview.rules.length})
                      </span>
                    </button>
                  </div>

                  {leftOpsTab === "cases" ? (
                    <CaseQueuePanel
                      embedded
                      cases={overview.cases}
                      selectedCaseId={selectedCaseId}
                      resolvingCaseId={resolvingCaseId}
                      onSelectAndBacktest={handleSelectAndBacktestCase}
                      onResolveCase={handleResolveCase}
                    />
                  ) : (
                    <RulesLifecycleCard
                      embedded
                      rules={overview.rules}
                      approvingKey={approvingKey}
                      archivingRuleId={archivingRuleId}
                      onApproveExistingRule={handleApproveExistingRule}
                      onBacktestExistingRule={handleBacktestExistingRule}
                      onArchiveRule={handleArchiveRule}
                    />
                  )}
                </section>

                {/* Right Column: Unified Rule Backtest & Custom Simulator */}
                <section
                  ref={backtestSectionRef}
                  className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5 xl:col-span-5"
                >
                  <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div
                      role="tablist"
                      className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={rightBacktestTab === "results"}
                        onClick={() => setRightBacktestTab("results")}
                        className={`min-h-[40px] flex-1 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition sm:min-h-0 sm:flex-none ${
                          rightBacktestTab === "results"
                            ? "bg-[#D82D8B] text-white shadow-xs"
                            : "bg-slate-100 text-slate-700 hover:bg-pink-50 hover:text-[#A50064]"
                        }`}
                      >
                        {t.workspace.backtestTabResults}
                      </button>

                      <button
                        type="button"
                        role="tab"
                        aria-selected={rightBacktestTab === "custom"}
                        onClick={() => setRightBacktestTab("custom")}
                        className={`min-h-[40px] flex-1 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition sm:min-h-0 sm:flex-none ${
                          rightBacktestTab === "custom"
                            ? "bg-[#D82D8B] text-white shadow-xs"
                            : "bg-slate-100 text-slate-700 hover:bg-pink-50 hover:text-[#A50064]"
                        }`}
                      >
                        {t.workspace.backtestTabCustom}
                      </button>
                    </div>

                    {rightBacktestTab === "results" && backtestResult?.caseId && (
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        Case #{backtestResult.caseId.slice(0, 8)}
                      </span>
                    )}
                  </div>

                  {rightBacktestTab === "results" ? (
                    <RuleBacktestPanel
                      embedded
                      backtestResult={backtestResult}
                      isRunningBacktest={isRunningBacktest}
                      approvingKey={approvingKey}
                      onApproveCandidate={handleApproveCandidate}
                    />
                  ) : (
                    <CustomRuleSimulatorCard
                      embedded
                      isRunningBacktest={isRunningBacktest}
                      customPatternType={customPatternType}
                      customPatternValue={customPatternValue}
                      customAction={customAction}
                      customRuleName={customRuleName}
                      onCustomPatternTypeChange={setCustomPatternType}
                      onCustomPatternValueChange={setCustomPatternValue}
                      onCustomActionChange={setCustomAction}
                      onCustomRuleNameChange={setCustomRuleName}
                      onRunCustomBacktest={() => void runCustomBacktest()}
                    />
                  )}
                </section>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
