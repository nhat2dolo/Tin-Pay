"use client";

import "@xyflow/react/dist/style.css";

import { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Globe,
  Landmark,
  Loader2,
  Network,
  Phone,
  Play,
  Sparkles,
} from "lucide-react";
import type { CampaignBriefResult } from "@/lib/core/campaign-brief";
import type {
  FraudCampaignCluster,
  FraudCaseNodeData,
  FraudEntityGraphData,
  FraudEntityGraphEdge,
  FraudEntityGraphNode,
  FraudIocNodeData,
} from "@/lib/core/entity-graph";
import type {
  CaseStatus,
  IocEntityType,
  RulePatternType,
  VerdictLevel,
} from "@/lib/db/schema";
import { useLocale } from "@/lib/i18n/locale-store";
import { CampaignBriefDrawer } from "@/components/workspace/campaign-brief-drawer";
import {
  extractBankBinFromDisplay,
  type WorkspaceRuleItem,
} from "@/components/workspace/types";

interface EntityGraphPanelProps {
  graph: FraudEntityGraphData;
  rules: readonly WorkspaceRuleItem[];
  resolvingCaseId: string | null;
  resolvingCampaignId: string | null;
  onSelectCaseForBacktest: (caseId: string) => void;
  onLoadIocIntoCustomBacktest: (params: {
    patternType: RulePatternType;
    patternValue: string;
    name: string;
  }) => void;
  onResolveCase: (caseId: string) => void;
  onResolveCampaign: (campaignId: string, caseIds: string[]) => void;
}

type IocNodeRenderData = FraudIocNodeData & {
  displayDegree?: number;
};

type CaseFlowNode = FlowNode<
  FraudCaseNodeData & Record<string, unknown>,
  "caseNode"
>;
type IocFlowNode = FlowNode<
  IocNodeRenderData & Record<string, unknown>,
  "iocNode"
>;
type GraphFlowNode = CaseFlowNode | IocFlowNode;
type GraphViewMode = "risky" | "all";
type RiskFocusResult =
  | { kind: "risky"; nodeIds: Set<string> }
  | { kind: "all_safe_active"; nodeIds: Set<string> }
  | { kind: "all_resolved"; nodeIds: Set<string> };

const BRAND_PINK = "#d82d8b";
const HUB_SOFT_BG = "#fdf2f8";

/** Compact 3-column layout (Case | Hub IOC | Leaf IOC), computed client-side only. */
const COLUMN_X = { case: 0, hub: 290, leaf: 580 } as const;
const ROW_GAP_Y = 102;
const DIMMED_OPACITY = 0.25;
const FIT_VIEW_OPTIONS = { padding: 0.2 } as const;

const VERDICT_ACCENT: Record<VerdictLevel, { bar: string; badge: string }> = {
  BLOCK: { bar: "#e11d48", badge: "bg-rose-50 text-rose-700 ring-rose-200" },
  COOLING_OFF: {
    bar: "#ea580c",
    badge: "bg-orange-50 text-orange-700 ring-orange-200",
  },
  WARN: { bar: "#d97706", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  ALLOW: {
    bar: "#16a34a",
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  },
};

const CASE_STATUS_BADGE_STYLE: Record<CaseStatus, string> = {
  escalated: "bg-rose-700 text-white",
  open: "bg-slate-800 text-white",
  resolved: "bg-slate-200 text-slate-700",
};

const HANDLE_BASE_STYLE = {
  width: 8,
  height: 8,
  minWidth: 0,
  minHeight: 0,
  border: "2px solid #ffffff",
} as const;

function IocTypeIcon({
  entityType,
  className,
}: {
  entityType: IocEntityType;
  className: string;
}) {
  switch (entityType) {
    case "bank_account":
    case "bank_bin":
      return <Landmark className={className} aria-hidden="true" />;
    case "phone":
      return <Phone className={className} aria-hidden="true" />;
    case "domain":
      return <Globe className={className} aria-hidden="true" />;
    default:
      return <AlertCircle className={className} aria-hidden="true" />;
  }
}

function mapIocToRulePattern(params: {
  entityType: IocEntityType;
  entityKey: string;
  entityDisplay: string;
}): { patternType: RulePatternType; patternValue: string } {
  const patternType: RulePatternType =
    params.entityType === "bank_account"
      ? "bank_account_hmac"
      : params.entityType === "phone"
        ? "phone_hmac"
        : params.entityType;
  const patternValue =
    patternType === "bank_account_hmac" || patternType === "phone_hmac"
      ? params.entityKey
      : patternType === "bank_bin"
        ? extractBankBinFromDisplay(params.entityDisplay)
        : params.entityDisplay;
  return { patternType, patternValue };
}

function findMatchingActiveRule(
  pivotIoc: {
    entityType: IocEntityType;
    entityKey: string;
    entityDisplay: string;
  },
  rules: readonly WorkspaceRuleItem[]
): WorkspaceRuleItem | null {
  const { patternType, patternValue } = mapIocToRulePattern(pivotIoc);
  const normalizedPivot = patternValue.trim().toLowerCase();
  if (!normalizedPivot) return null;

  for (const rule of rules) {
    if (rule.status !== "active") continue;
    const normalizedRule = rule.patternValue.trim().toLowerCase();
    if (!normalizedRule) continue;

    if (rule.patternType === patternType && normalizedRule === normalizedPivot) {
      return rule;
    }
    if (
      pivotIoc.entityType === "domain" &&
      rule.patternType === "domain_keyword" &&
      normalizedPivot.includes(normalizedRule)
    ) {
      return rule;
    }
  }
  return null;
}

/**
 * Computes the active subgraph for Risk-Focus mode:
 * - Unresolved risky cases (`status !== "resolved" && verdict !== "ALLOW"`) + active Hubs and their unresolved linked cases.
 * - When only unresolved ALLOW cases exist, shows active safe cases (`all_safe_active`).
 * - When all cases are resolved, returns `all_resolved` so the active Map stays clean.
 */
function computeRiskFocus(
  nodes: readonly FraudEntityGraphNode[],
  edges: readonly FraudEntityGraphEdge[]
): RiskFocusResult {
  const activeCaseIds = new Set<string>();
  const activeRiskyCaseIds = new Set<string>();
  const activeHubIds = new Set<string>();

  for (const node of nodes) {
    if (node.data.kind === "case") {
      if (node.data.status !== "resolved") {
        activeCaseIds.add(node.id);
        if (node.data.verdict !== "ALLOW") {
          activeRiskyCaseIds.add(node.id);
        }
      }
    } else if (node.data.isHub) {
      activeHubIds.add(node.id);
    }
  }

  if (activeRiskyCaseIds.size > 0 || activeHubIds.size > 0) {
    const nodeIds = new Set<string>([...activeRiskyCaseIds, ...activeHubIds]);
    for (const edge of edges) {
      if (activeRiskyCaseIds.has(edge.source)) {
        nodeIds.add(edge.target);
      }
      if (activeHubIds.has(edge.target) && activeCaseIds.has(edge.source)) {
        nodeIds.add(edge.source);
      }
    }
    return { kind: "risky", nodeIds };
  }

  if (activeCaseIds.size > 0) {
    const nodeIds = new Set<string>(activeCaseIds);
    for (const edge of edges) {
      if (activeCaseIds.has(edge.source)) {
        nodeIds.add(edge.target);
      }
    }
    return { kind: "all_safe_active", nodeIds };
  }

  return { kind: "all_resolved", nodeIds: new Set<string>() };
}

const CaseGraphNode = memo(function CaseGraphNode({
  data,
  selected,
}: NodeProps<CaseFlowNode>) {
  const { t } = useLocale();
  const accent = VERDICT_ACCENT[data.verdict];
  const isResolved = data.status === "resolved";

  return (
    <div
      title={data.summary}
      className={`relative w-[228px] rounded-xl border bg-white py-2 pr-2.5 pl-3.5 text-left shadow-sm transition-shadow ${
        isResolved ? "opacity-70" : ""
      } ${
        selected
          ? "border-slate-900 ring-2 ring-slate-900/15"
          : "border-slate-200"
      }`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1 rounded-l-xl"
        style={{ backgroundColor: accent.bar }}
      />
      <div className="flex items-center gap-1.5">
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] leading-none font-bold ring-1 ${accent.badge}`}
        >
          {data.verdict}
        </span>
        <span className="text-xs font-bold text-slate-900 tabular-nums">
          {data.riskScore}
        </span>
        {isResolved && (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] leading-none font-semibold text-slate-600 ring-1 ring-slate-200">
            {t.workspace.graphCaseResolvedPill}
          </span>
        )}
        <span className="ml-auto text-[10px] font-semibold text-slate-500 tabular-nums">
          #{data.shortId}
        </span>
      </div>
      <p className="mt-1 line-clamp-1 text-[11px] leading-4 text-slate-700">
        {data.summary}
      </p>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        style={{ ...HANDLE_BASE_STYLE, background: accent.bar }}
      />
    </div>
  );
});

const IocGraphNode = memo(function IocGraphNode({
  data,
  selected,
}: NodeProps<IocFlowNode>) {
  const { t } = useLocale();
  const typeLabel =
    t.workspace.graphEntityTypeLabels[data.entityType] ?? data.entityType;
  const badgeCount = data.displayDegree ?? data.activeDegree ?? data.degree;

  return (
    <div
      title={data.entityDisplay}
      className={`relative flex w-[220px] items-center gap-2 rounded-full py-1.5 pr-3 pl-1.5 text-left shadow-sm transition-shadow ${
        data.isHub ? "" : "border border-slate-200 bg-white"
      } ${selected ? "ring-2 ring-slate-900/40 ring-offset-1" : ""}`}
      style={
        data.isHub
          ? { backgroundColor: HUB_SOFT_BG, border: `2px solid ${BRAND_PINK}` }
          : undefined
      }
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={false}
        style={{
          ...HANDLE_BASE_STYLE,
          background: data.isHub ? BRAND_PINK : "#cbd5e1",
        }}
      />
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
          data.isHub
            ? "bg-[#d82d8b] text-white"
            : "bg-slate-100 text-slate-600"
        }`}
      >
        <IocTypeIcon entityType={data.entityType} className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] leading-4 font-semibold text-slate-900">
          {data.entityDisplay}
        </span>
        <span className="block truncate text-[10px] leading-3.5 text-slate-500">
          {typeLabel}
        </span>
      </span>
      {data.isHub && (
        <span className="absolute -top-2.5 right-3 rounded-full bg-[#d82d8b] px-2 py-0.5 text-[10px] leading-none font-bold whitespace-nowrap text-white shadow-sm">
          {t.workspace.graphNodeHubBadge.replace("{count}", String(badgeCount))}
        </span>
      )}
    </div>
  );
});

function CampaignClusterCard({
  campaign,
  matchedRule,
  isBriefLoading,
  isBriefReviewed,
  isResolvingCampaign,
  onBacktest,
  onBrief,
  onResolve,
}: {
  campaign: FraudCampaignCluster;
  matchedRule: WorkspaceRuleItem | null;
  isBriefLoading: boolean;
  isBriefReviewed: boolean;
  isResolvingCampaign: boolean;
  onBacktest: () => void;
  onBrief: () => void;
  onResolve: () => void;
}) {
  const { t } = useLocale();
  const isMitigated = matchedRule !== null;

  return (
    <div
      className={`flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border bg-white px-2.5 py-2 text-xs shadow-2xs sm:w-auto sm:py-1.5 ${
        isMitigated ? "border-emerald-200" : "border-amber-300"
      }`}
    >
      <span
        className={`font-mono font-bold ${
          isMitigated ? "text-emerald-900" : "text-amber-900"
        }`}
      >
        {campaign.id}
      </span>
      <span className="font-mono text-slate-700 tabular-nums">
        {campaign.caseCount} {t.workspace.graphCampaignCasesLabel} ·{" "}
        {t.workspace.graphCampaignAvgScoreLabel}: {campaign.avgRiskScore}
      </span>
      <span className="min-w-0 font-mono font-semibold break-all text-slate-900">
        {t.workspace.graphCampaignPivotLabel}: {campaign.pivotIoc.entityDisplay}
      </span>
      {matchedRule && (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-emerald-800">
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>
            {t.workspace.graphCampaignBlockedBadge.replace(
              "{action}",
              matchedRule.action
            )}
          </span>
        </span>
      )}
      <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
        {!isMitigated && (
          <button
            type="button"
            onClick={onBacktest}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-md bg-[#D82D8B] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white transition hover:bg-[#A50064] sm:min-h-0 sm:flex-none"
          >
            <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{t.workspace.graphCampaignBacktestBtn}</span>
          </button>
        )}
        <button
          type="button"
          disabled={isBriefLoading}
          onClick={onBrief}
          className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition disabled:opacity-60 sm:min-h-0 sm:flex-none ${
            isBriefReviewed
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
              : "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100"
          }`}
        >
          {isBriefLoading ? (
            <Loader2
              className="h-3 w-3 shrink-0 animate-spin"
              aria-hidden="true"
            />
          ) : isBriefReviewed ? (
            <CheckCircle2
              className="h-3 w-3 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
          ) : (
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
          )}
          <span>{t.workspace.campaignBrief.triggerBtn}</span>
        </button>
        <button
          type="button"
          disabled={isResolvingCampaign}
          onClick={onResolve}
          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 sm:min-h-0 sm:flex-none"
        >
          {isResolvingCampaign ? (
            <Loader2
              className="h-3 w-3 shrink-0 animate-spin"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          )}
          <span>
            {isResolvingCampaign
              ? t.workspace.graphCampaignResolvingBtn
              : t.workspace.graphCampaignResolveBtn}
          </span>
        </button>
      </div>
    </div>
  );
}

// Declared at module scope so React Flow never re-mounts custom nodes between renders.
const NODE_TYPES = {
  caseNode: CaseGraphNode,
  iocNode: IocGraphNode,
} satisfies NodeTypes;

export function EntityGraphPanel({
  graph,
  rules,
  resolvingCaseId,
  resolvingCampaignId,
  onSelectCaseForBacktest,
  onLoadIocIntoCustomBacktest,
  onResolveCase,
  onResolveCampaign,
}: EntityGraphPanelProps) {
  const { locale, t } = useLocale();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<GraphViewMode>("risky");
  const [showMitigatedCampaigns, setShowMitigatedCampaigns] = useState(false);
  const [briefedCampaignKeys, setBriefedCampaignKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [briefDrawerOpen, setBriefDrawerOpen] = useState(false);
  const [activeBriefCampaign, setActiveBriefCampaign] = useState<{
    id: string;
    caseIds: string[];
    pivotKey: string;
  } | null>(null);
  const [briefResult, setBriefResult] = useState<CampaignBriefResult | null>(
    null
  );
  const [isBriefLoading, setIsBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const briefReqSeqRef = useRef(0);

  const requestCampaignBrief = useCallback(
    async (campaign: { id: string; caseIds: string[]; pivotKey: string }) => {
      const seq = briefReqSeqRef.current + 1;
      briefReqSeqRef.current = seq;
      setActiveBriefCampaign({
        id: campaign.id,
        caseIds: [...campaign.caseIds],
        pivotKey: campaign.pivotKey,
      });
      setBriefDrawerOpen(true);
      setIsBriefLoading(true);
      setBriefError(null);
      setBriefResult(null);

      try {
        const res = await fetch("/api/workspace/campaigns/brief", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            caseIds: campaign.caseIds.slice(0, 20),
            locale,
          }),
        });

        if (briefReqSeqRef.current !== seq) return;

        if (res.status === 401) {
          setBriefError(t.workspace.campaignBrief.errorUnauthorized);
          return;
        }
        if (res.status === 403) {
          setBriefError(t.workspace.campaignBrief.errorForbidden);
          return;
        }
        if (res.status === 404) {
          setBriefError(t.workspace.campaignBrief.errorNotFound);
          return;
        }
        if (res.status === 429) {
          setBriefError(t.workspace.campaignBrief.errorRateLimited);
          return;
        }
        if (!res.ok) {
          setBriefError(t.workspace.campaignBrief.errorGeneric);
          return;
        }

        const payload = (await res.json()) as CampaignBriefResult & {
          ok: true;
        };
        if (briefReqSeqRef.current !== seq) return;
        setBriefResult(payload);
        setBriefedCampaignKeys((prev) => {
          if (prev.has(campaign.pivotKey)) return prev;
          const next = new Set(prev);
          next.add(campaign.pivotKey);
          return next;
        });
      } catch {
        if (briefReqSeqRef.current !== seq) return;
        setBriefError(t.workspace.campaignBrief.errorGeneric);
      } finally {
        if (briefReqSeqRef.current === seq) {
          setIsBriefLoading(false);
        }
      }
    },
    [
      locale,
      t.workspace.campaignBrief.errorForbidden,
      t.workspace.campaignBrief.errorGeneric,
      t.workspace.campaignBrief.errorNotFound,
      t.workspace.campaignBrief.errorRateLimited,
      t.workspace.campaignBrief.errorUnauthorized,
    ]
  );

  const { pendingCampaigns, mitigatedCampaigns } = useMemo(() => {
    const pending: Array<{ campaign: FraudCampaignCluster }> = [];
    const mitigated: Array<{
      campaign: FraudCampaignCluster;
      matchedRule: WorkspaceRuleItem;
    }> = [];
    for (const campaign of graph.campaigns) {
      const matchedRule = findMatchingActiveRule(campaign.pivotIoc, rules);
      if (matchedRule) {
        mitigated.push({ campaign, matchedRule });
      } else {
        pending.push({ campaign });
      }
    }
    return { pendingCampaigns: pending, mitigatedCampaigns: mitigated };
  }, [graph.campaigns, rules]);

  const riskFocus = useMemo(
    () => computeRiskFocus(graph.nodes, graph.edges),
    [graph.nodes, graph.edges]
  );
  const showAllSafeHint =
    viewMode === "risky" &&
    riskFocus.kind === "all_safe_active" &&
    graph.nodes.length > 0;
  const showAllResolvedEmpty =
    viewMode === "risky" &&
    riskFocus.kind === "all_resolved" &&
    graph.nodes.length > 0;

  const visibleGraphNodes = useMemo(
    () =>
      viewMode === "risky"
        ? graph.nodes.filter((node) => riskFocus.nodeIds.has(node.id))
        : graph.nodes,
    [graph.nodes, viewMode, riskFocus]
  );

  const visibleNodeIds = useMemo(
    () => new Set(visibleGraphNodes.map((node) => node.id)),
    [visibleGraphNodes]
  );

  const visibleGraphEdges = useMemo(
    () =>
      graph.edges.filter(
        (edge) =>
          visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target)
      ),
    [graph.edges, visibleNodeIds]
  );

  const visibleEdgeCountByTarget = useMemo(() => {
    const counts = new Map<string, number>();
    for (const edge of visibleGraphEdges) {
      counts.set(edge.target, (counts.get(edge.target) ?? 0) + 1);
    }
    return counts;
  }, [visibleGraphEdges]);

  const hubNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const node of graph.nodes) {
      if (node.data.kind === "ioc" && node.data.isHub) ids.add(node.id);
    }
    return ids;
  }, [graph.nodes]);

  // A selection hidden by the active filter no longer drives focus or the inspector.
  const activeSelectedId =
    selectedNodeId !== null && visibleNodeIds.has(selectedNodeId)
      ? selectedNodeId
      : null;

  const focusNodeIds = useMemo(() => {
    if (activeSelectedId === null) return null;
    const ids = new Set<string>([activeSelectedId]);
    for (const edge of visibleGraphEdges) {
      if (edge.source === activeSelectedId) ids.add(edge.target);
      else if (edge.target === activeSelectedId) ids.add(edge.source);
    }
    return ids;
  }, [activeSelectedId, visibleGraphEdges]);

  const flowNodes = useMemo<GraphFlowNode[]>(() => {
    const caseColumn: FraudEntityGraphNode[] = [];
    const hubColumn: FraudEntityGraphNode[] = [];
    const leafColumn: FraudEntityGraphNode[] = [];

    for (const node of visibleGraphNodes) {
      if (node.data.kind === "case") caseColumn.push(node);
      else if (node.data.isHub) hubColumn.push(node);
      else leafColumn.push(node);
    }

    const tallest = Math.max(
      caseColumn.length,
      hubColumn.length,
      leafColumn.length
    );
    const result: GraphFlowNode[] = [];

    const placeColumn = (column: FraudEntityGraphNode[], x: number) => {
      // Vertically center shorter columns against the tallest one.
      const offsetY = ((tallest - column.length) * ROW_GAP_Y) / 2;
      column.forEach((node, index) => {
        const dimmed = focusNodeIds !== null && !focusNodeIds.has(node.id);
        const base = {
          id: node.id,
          position: { x, y: offsetY + index * ROW_GAP_Y },
          draggable: false,
          connectable: false,
          selected: node.id === activeSelectedId,
          style: {
            opacity: dimmed ? DIMMED_OPACITY : 1,
            transition: "opacity 160ms ease",
          },
        };
        if (node.data.kind === "case") {
          result.push({ ...base, type: "caseNode", data: node.data });
        } else {
          result.push({
            ...base,
            type: "iocNode",
            data: {
              ...node.data,
              displayDegree:
                visibleEdgeCountByTarget.get(node.id) ?? node.data.activeDegree,
            },
          });
        }
      });
    };

    placeColumn(caseColumn, COLUMN_X.case);
    placeColumn(hubColumn, COLUMN_X.hub);
    placeColumn(leafColumn, COLUMN_X.leaf);
    return result;
  }, [
    visibleGraphNodes,
    focusNodeIds,
    activeSelectedId,
    visibleEdgeCountByTarget,
  ]);

  const flowEdges = useMemo<FlowEdge[]>(() => {
    return visibleGraphEdges.map((edge) => {
      const isHubEdge = hubNodeIds.has(edge.target);
      const isFocused =
        activeSelectedId === null ||
        edge.source === activeSelectedId ||
        edge.target === activeSelectedId;
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: "smoothstep",
        animated: isHubEdge,
        selectable: false,
        focusable: false,
        style: {
          stroke: isHubEdge ? BRAND_PINK : "#cbd5e1",
          strokeWidth: isHubEdge ? 2.2 : 1.4,
          opacity: isFocused ? 1 : DIMMED_OPACITY,
          transition: "opacity 160ms ease",
        },
      };
    });
  }, [visibleGraphEdges, hubNodeIds, activeSelectedId]);

  const selectedGraphNode: FraudEntityGraphNode | null = useMemo(() => {
    if (!activeSelectedId) return null;
    return graph.nodes.find((n) => n.id === activeSelectedId) ?? null;
  }, [graph.nodes, activeSelectedId]);

  const viewModeOptions: Array<{ key: GraphViewMode; label: string }> = [
    { key: "risky", label: t.workspace.graphFilterFocusRisky },
    { key: "all", label: t.workspace.graphFilterShowAll },
  ];

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <GitBranch
              className="h-4 w-4 shrink-0 text-slate-700"
              aria-hidden="true"
            />
            <h2 className="text-sm font-bold text-slate-900">
              {t.workspace.graphTitle}
            </h2>
          </div>
          <p className="mt-1 text-xs break-words text-slate-600">
            {t.workspace.graphSubtitle}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-3 w-1 rounded-full bg-[#e11d48]"
              />
              {t.workspace.graphLegendRiskyCase}
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-full border-2 border-[#d82d8b] bg-[#fdf2f8]"
              />
              {t.workspace.graphLegendSharedHub}
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-full border border-slate-300 bg-white"
              />
              {t.workspace.graphLegendSingleEntity}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <span className="rounded-md border border-pink-200 bg-pink-50 px-2 py-1 font-bold text-[#a50064]">
            {t.workspace.graphHubBadge}: {graph.hubCount}
          </span>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-700">
            {graph.totalCaseNodes}C / {graph.totalIocNodes} IOC
          </span>
        </div>
      </div>

      {pendingCampaigns.length > 0 && (
        <div className="mt-3 min-w-0 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 sm:p-3">
          <p className="text-[11px] font-bold tracking-wide text-amber-900 uppercase">
            {t.workspace.graphCampaignsHeading} ({pendingCampaigns.length})
          </p>
          <div className="mt-2 flex min-w-0 flex-wrap gap-2">
            {pendingCampaigns.map(({ campaign }) => {
              const { patternType: pType, patternValue: pValue } =
                mapIocToRulePattern(campaign.pivotIoc);
              const pivotKey = `${campaign.pivotIoc.entityType}:${campaign.pivotIoc.entityKey}`;

              return (
                <CampaignClusterCard
                  key={campaign.id}
                  campaign={campaign}
                  matchedRule={null}
                  isBriefLoading={
                    isBriefLoading && activeBriefCampaign?.id === campaign.id
                  }
                  isBriefReviewed={briefedCampaignKeys.has(pivotKey)}
                  isResolvingCampaign={resolvingCampaignId === campaign.id}
                  onBacktest={() =>
                    onLoadIocIntoCustomBacktest({
                      patternType: pType,
                      patternValue: pValue,
                      name: `Block ${campaign.id} pivot ${campaign.pivotIoc.entityDisplay}`,
                    })
                  }
                  onBrief={() =>
                    void requestCampaignBrief({
                      id: campaign.id,
                      caseIds: campaign.caseIds,
                      pivotKey,
                    })
                  }
                  onResolve={() =>
                    onResolveCampaign(campaign.id, campaign.caseIds)
                  }
                />
              );
            })}
          </div>
        </div>
      )}

      {mitigatedCampaigns.length > 0 && (
        <div className="mt-3 min-w-0 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 sm:p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-emerald-900">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span className="break-words">
                {t.workspace.graphCampaignMitigatedSummary.replace(
                  "{count}",
                  String(mitigatedCampaigns.length)
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowMitigatedCampaigns((prev) => !prev)}
              aria-expanded={showMitigatedCampaigns}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-emerald-900 transition hover:bg-emerald-50 sm:min-h-0"
            >
              <span>
                {showMitigatedCampaigns
                  ? t.workspace.graphCampaignMitigatedHide
                  : t.workspace.graphCampaignMitigatedShow}
              </span>
              {showMitigatedCampaigns ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          {showMitigatedCampaigns && (
            <div className="mt-2 flex min-w-0 flex-wrap gap-2">
              {mitigatedCampaigns.map(({ campaign, matchedRule }) => {
                const pivotKey = `${campaign.pivotIoc.entityType}:${campaign.pivotIoc.entityKey}`;

                return (
                  <CampaignClusterCard
                    key={campaign.id}
                    campaign={campaign}
                    matchedRule={matchedRule}
                    isBriefLoading={
                      isBriefLoading && activeBriefCampaign?.id === campaign.id
                    }
                    isBriefReviewed={briefedCampaignKeys.has(pivotKey)}
                    isResolvingCampaign={resolvingCampaignId === campaign.id}
                    onBacktest={() => {}}
                    onBrief={() =>
                      void requestCampaignBrief({
                        id: campaign.id,
                        caseIds: campaign.caseIds,
                        pivotKey,
                      })
                    }
                    onResolve={() =>
                      onResolveCampaign(campaign.id, campaign.caseIds)
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:gap-4 xl:grid-cols-12">
        {/* Graph canvas with quick view filter */}
        <div className="min-w-0 xl:col-span-9">
          {graph.nodes.length === 0 ? (
            <div className="flex h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600 sm:h-[380px] lg:h-[480px]">
              <Network
                className="mb-2 h-6 w-6 text-slate-400"
                aria-hidden="true"
              />
              <span>{t.workspace.graphEmpty}</span>
            </div>
          ) : (
            <>
              <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label={t.workspace.graphFilterAriaLabel}
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                >
                  {viewModeOptions.map((opt) => {
                    const active = viewMode === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setViewMode(opt.key)}
                        className={`inline-flex min-h-[38px] items-center rounded-md px-3 text-xs font-semibold whitespace-nowrap transition sm:min-h-[30px] ${
                          active
                            ? "bg-[#D82D8B] text-white shadow-xs"
                            : "text-slate-600 hover:bg-pink-50 hover:text-[#A50064]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {t.workspace.graphFilterVisibleCount
                    .replace("{visible}", String(visibleGraphNodes.length))
                    .replace("{total}", String(graph.nodes.length))}
                </span>
              </div>

              {showAllSafeHint && (
                <p className="mb-2 text-[11px] text-slate-500">
                  {t.workspace.graphFilterAllSafeHint}
                </p>
              )}

              {showAllResolvedEmpty ? (
                <div className="flex h-[280px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 p-6 text-center text-xs text-slate-700 sm:h-[380px] lg:h-[480px]">
                  <CheckCircle2
                    className="h-7 w-7 text-emerald-600"
                    aria-hidden="true"
                  />
                  <p className="max-w-md leading-5 font-medium">
                    {t.workspace.graphFilterAllResolvedHint}
                  </p>
                  <button
                    type="button"
                    onClick={() => setViewMode("all")}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50 sm:min-h-0"
                  >
                    {t.workspace.graphFilterSwitchAllBtn}
                  </button>
                </div>
              ) : (
                <div className="h-[280px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:h-[380px] lg:h-[480px]">
                  <ReactFlow<GraphFlowNode, FlowEdge>
                    key={`${viewMode}-${riskFocus.kind}`}
                    forceColorMode="light"
                    nodes={flowNodes}
                    edges={flowEdges}
                    nodeTypes={NODE_TYPES}
                    onNodeClick={(_event, node) => setSelectedNodeId(node.id)}
                    onPaneClick={() => setSelectedNodeId(null)}
                    fitView
                    fitViewOptions={FIT_VIEW_OPTIONS}
                    minZoom={0.1}
                    nodesDraggable={false}
                    nodesConnectable={false}
                    elementsSelectable={true}
                  >
                    <Background color="#cbd5e1" gap={18} />
                    <Controls />
                  </ReactFlow>
                </div>
              )}
            </>
          )}
        </div>

        {/* Side Node Inspector (auto height on mobile, fixed column on xl) */}
        <aside className="h-auto max-h-[340px] min-w-0 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:p-3.5 xl:col-span-3 xl:h-[480px] xl:max-h-none">
          <span className="block font-bold tracking-wide text-slate-600 uppercase">
            {t.workspace.graphInspectorHeading}
          </span>

          {!selectedGraphNode ? (
            <p className="mt-2 leading-5 text-slate-600">
              {t.workspace.graphInspectorEmpty}
            </p>
          ) : selectedGraphNode.data.kind === "case" ? (
            <div className="mt-2.5 space-y-2.5">
              <div className="space-y-1">
                <span className="block font-bold text-slate-900">
                  {t.workspace.graphInspectorCaseTitle}
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${CASE_STATUS_BADGE_STYLE[selectedGraphNode.data.status]}`}
                  >
                    {t.workspace.queueStatusLabels[selectedGraphNode.data.status]}
                  </span>
                  <span className="font-mono font-bold text-slate-700">
                    #{selectedGraphNode.data.shortId}
                  </span>
                  <span className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono font-bold text-slate-900">
                    {selectedGraphNode.data.verdict} ·{" "}
                    {selectedGraphNode.data.riskScore}
                  </span>
                </div>
              </div>
              <p className="leading-5 break-words text-slate-700">
                {selectedGraphNode.data.summary}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (selectedGraphNode.data.kind === "case") {
                    onSelectCaseForBacktest(selectedGraphNode.data.caseId);
                  }
                }}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#D82D8B] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#A50064]"
              >
                <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{t.workspace.graphInspectorProposeBtn}</span>
              </button>
              {selectedGraphNode.data.status !== "resolved" && (
                <button
                  type="button"
                  disabled={
                    resolvingCaseId === selectedGraphNode.data.caseId
                  }
                  onClick={() => {
                    if (selectedGraphNode.data.kind === "case") {
                      onResolveCase(selectedGraphNode.data.caseId);
                    }
                  }}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {resolvingCaseId === selectedGraphNode.data.caseId ? (
                    <Loader2
                      className="h-3 w-3 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {resolvingCaseId === selectedGraphNode.data.caseId
                      ? t.workspace.graphInspectorResolvingBtn
                      : t.workspace.graphInspectorResolveBtn}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              <div className="space-y-1">
                <span className="block font-bold text-slate-900">
                  {t.workspace.graphInspectorIocTitle}
                </span>
                <p className="font-mono font-bold break-all text-slate-900">
                  {selectedGraphNode.data.entityDisplay}
                </p>
                <span className="inline-block max-w-full rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold break-words text-slate-800">
                  {t.workspace.graphEntityTypeLabels[
                    selectedGraphNode.data.entityType
                  ] ?? selectedGraphNode.data.entityType}{" "}
                  · {t.workspace.graphInspectorLinkedCases}:{" "}
                  {selectedGraphNode.data.degree}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {selectedGraphNode.data.linkedCaseIds.map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onSelectCaseForBacktest(cid)}
                    className="min-h-[32px] rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-100 sm:min-h-0"
                  >
                    #{cid.slice(0, 8)}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (selectedGraphNode.data.kind !== "ioc") return;
                  const d = selectedGraphNode.data;
                  const { patternType, patternValue } = mapIocToRulePattern(d);
                  onLoadIocIntoCustomBacktest({
                    patternType,
                    patternValue,
                    name: `Block ${d.entityType} ${d.entityDisplay}`,
                  });
                }}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
              >
                <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{t.workspace.graphInspectorBacktestIocBtn}</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      <CampaignBriefDrawer
        key={`${activeBriefCampaign?.id ?? "closed"}-${locale}`}
        open={briefDrawerOpen}
        campaignId={activeBriefCampaign?.id ?? null}
        brief={briefResult}
        isLoading={isBriefLoading}
        errorMessage={briefError}
        initialContentLang={locale}
        onClose={() => setBriefDrawerOpen(false)}
        onRetry={() => {
          if (activeBriefCampaign) {
            void requestCampaignBrief(activeBriefCampaign);
          }
        }}
      />
    </section>
  );
}
