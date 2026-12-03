"use client";

import "@xyflow/react/dist/style.css";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Position,
  ReactFlow,
  type Edge as FlowEdge,
  type Node as FlowNode,
} from "@xyflow/react";
import { GitBranch, Loader2, Network, Play, Sparkles } from "lucide-react";
import type { CampaignBriefResult } from "@/lib/core/campaign-brief";
import type {
  FraudEntityGraphData,
  FraudEntityGraphNode,
  FraudEntityGraphNodeData,
} from "@/lib/core/entity-graph";
import type { RulePatternType } from "@/lib/db/schema";
import { useLocale } from "@/lib/i18n/locale-store";
import { CampaignBriefDrawer } from "@/components/workspace/campaign-brief-drawer";
import { extractBankBinFromDisplay } from "@/components/workspace/types";

interface EntityGraphPanelProps {
  graph: FraudEntityGraphData;
  onSelectCaseForBacktest: (caseId: string) => void;
  onLoadIocIntoCustomBacktest: (params: {
    patternType: RulePatternType;
    patternValue: string;
    name: string;
  }) => void;
}

type GraphFlowNode = FlowNode<
  FraudEntityGraphNodeData & Record<string, unknown>
>;

export function EntityGraphPanel({
  graph,
  onSelectCaseForBacktest,
  onLoadIocIntoCustomBacktest,
}: EntityGraphPanelProps) {
  const { locale, t } = useLocale();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [briefDrawerOpen, setBriefDrawerOpen] = useState(false);
  const [activeBriefCampaign, setActiveBriefCampaign] = useState<{
    id: string;
    caseIds: string[];
  } | null>(null);
  const [briefResult, setBriefResult] = useState<CampaignBriefResult | null>(
    null
  );
  const [isBriefLoading, setIsBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const briefReqSeqRef = useRef(0);

  const requestCampaignBrief = useCallback(
    async (campaign: { id: string; caseIds: string[] }) => {
      const seq = briefReqSeqRef.current + 1;
      briefReqSeqRef.current = seq;
      setActiveBriefCampaign({
        id: campaign.id,
        caseIds: [...campaign.caseIds],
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

  const flowNodes = useMemo<GraphFlowNode[]>(() => {
    return graph.nodes.map((node) => {
      const isSelected = node.id === selectedNodeId;
      const isCase = node.data.kind === "case";
      const isHub = node.data.kind === "ioc" && node.data.isHub;

      return {
        id: node.id,
        type: isCase ? "input" : "output",
        position: node.position,
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        draggable: false,
        connectable: false,
        data: {
          ...node.data,
        },
        style: {
          width: isCase ? 250 : 230,
          borderRadius: 10,
          padding: "8px 10px",
          fontSize: 11,
          fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
          fontWeight: isHub ? 700 : 600,
          backgroundColor: isHub
            ? "#fffbeb"
            : isCase
              ? "#ffffff"
              : "#f8fafc",
          color: "#0f172a",
          border: isSelected
            ? "2px solid #0f172a"
            : isHub
              ? "2px solid #d97706"
              : "1px solid #cbd5e1",
          boxShadow: isHub ? "0 1px 4px rgba(217, 119, 6, 0.16)" : undefined,
        },
      };
    });
  }, [graph.nodes, selectedNodeId]);

  const flowEdges = useMemo<FlowEdge[]>(() => {
    return graph.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      animated: edge.animated,
      style: {
        stroke: edge.animated ? "#d97706" : "#94a3b8",
        strokeWidth: edge.animated ? 2 : 1.25,
      },
    }));
  }, [graph.edges]);

  const selectedGraphNode: FraudEntityGraphNode | null = useMemo(() => {
    if (!selectedNodeId) return null;
    return graph.nodes.find((n) => n.id === selectedNodeId) ?? null;
  }, [graph.nodes, selectedNodeId]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">
              {t.workspace.graphTitle}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {t.workspace.graphSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 font-bold text-amber-900">
            {t.workspace.graphHubBadge}: {graph.hubCount}
          </span>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-700">
            {graph.totalCaseNodes}C / {graph.totalIocNodes} IOC
          </span>
        </div>
      </div>

      {graph.campaigns.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-900">
            {t.workspace.graphCampaignsHeading} ({graph.campaigns.length})
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {graph.campaigns.map((campaign) => {
              const pType: RulePatternType =
                campaign.pivotIoc.entityType === "bank_account"
                  ? "bank_account_hmac"
                  : campaign.pivotIoc.entityType === "phone"
                    ? "phone_hmac"
                    : campaign.pivotIoc.entityType;
              const pValue =
                pType === "bank_account_hmac" || pType === "phone_hmac"
                  ? campaign.pivotIoc.entityKey
                  : pType === "bank_bin"
                    ? extractBankBinFromDisplay(campaign.pivotIoc.entityDisplay)
                    : campaign.pivotIoc.entityDisplay;

              return (
                <div
                  key={campaign.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs shadow-2xs"
                >
                  <span className="font-mono font-bold text-amber-900">
                    {campaign.id}
                  </span>
                  <span className="font-mono text-slate-700 tabular-nums">
                    {campaign.caseCount} {t.workspace.graphCampaignCasesLabel} ·{" "}
                    {t.workspace.graphCampaignAvgScoreLabel}:{" "}
                    {campaign.avgRiskScore}
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {t.workspace.graphCampaignPivotLabel}:{" "}
                    {campaign.pivotIoc.entityDisplay}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onLoadIocIntoCustomBacktest({
                        patternType: pType,
                        patternValue: pValue,
                        name: `Block ${campaign.id} pivot ${campaign.pivotIoc.entityDisplay}`,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-[#D82D8B] px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-[#A50064]"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>{t.workspace.graphCampaignBacktestBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      isBriefLoading && activeBriefCampaign?.id === campaign.id
                    }
                    onClick={() =>
                      void requestCampaignBrief({
                        id: campaign.id,
                        caseIds: campaign.caseIds,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-950 transition hover:bg-amber-100 disabled:opacity-60"
                  >
                    {isBriefLoading &&
                    activeBriefCampaign?.id === campaign.id ? (
                      <Loader2
                        className="h-3 w-3 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{t.workspace.campaignBrief.triggerBtn}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-3 grid gap-4 xl:grid-cols-12">
        {/* Main Full-Width ReactFlow Canvas */}
        <div className="xl:col-span-9">
          {graph.nodes.length === 0 ? (
            <div className="flex h-[460px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600 lg:h-[520px]">
              <Network
                className="mb-2 h-6 w-6 text-slate-400"
                aria-hidden="true"
              />
              <span>{t.workspace.graphEmpty}</span>
            </div>
          ) : (
            <div className="h-[460px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 lg:h-[520px]">
              <ReactFlow
                forceColorMode="light"
                nodes={flowNodes}
                edges={flowEdges}
                onNodeClick={(_event, node) => setSelectedNodeId(node.id)}
                fitView
                fitViewOptions={{ padding: 0.14 }}
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable={true}
              >
                <Background color="#cbd5e1" gap={18} />
                <Controls />
              </ReactFlow>
            </div>
          )}
        </div>

        {/* Fixed Side Node Inspector */}
        <aside className="h-[460px] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs lg:h-[520px] xl:col-span-3">
          <span className="block font-bold uppercase tracking-wide text-slate-600">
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
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-bold text-slate-700">
                    #{selectedGraphNode.data.shortId}
                  </span>
                  <span className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono font-bold text-slate-900">
                    {selectedGraphNode.data.verdict} ·{" "}
                    {selectedGraphNode.data.riskScore}
                  </span>
                </div>
              </div>
              <p className="leading-5 text-slate-700">
                {selectedGraphNode.data.summary}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (selectedGraphNode.data.kind === "case") {
                    onSelectCaseForBacktest(selectedGraphNode.data.caseId);
                  }
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#D82D8B] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#A50064]"
              >
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>{t.workspace.graphInspectorProposeBtn}</span>
              </button>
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
                <span className="inline-block rounded border border-slate-300 bg-white px-2 py-0.5 font-mono font-bold text-slate-800">
                  {selectedGraphNode.data.entityType} ·{" "}
                  {t.workspace.graphInspectorLinkedCases}:{" "}
                  {selectedGraphNode.data.degree}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {selectedGraphNode.data.linkedCaseIds.map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onSelectCaseForBacktest(cid)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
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
                  const mappedType: RulePatternType =
                    d.entityType === "bank_account"
                      ? "bank_account_hmac"
                      : d.entityType === "phone"
                        ? "phone_hmac"
                        : d.entityType;
                  const patternValue =
                    mappedType === "bank_account_hmac" ||
                    mappedType === "phone_hmac"
                      ? d.entityKey
                      : mappedType === "bank_bin"
                        ? extractBankBinFromDisplay(d.entityDisplay)
                        : d.entityDisplay;
                  onLoadIocIntoCustomBacktest({
                    patternType: mappedType,
                    patternValue,
                    name: `Block ${d.entityType} ${d.entityDisplay}`,
                  });
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
              >
                <Play className="h-3 w-3" aria-hidden="true" />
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
