import { maskPiiText } from "@/lib/core/prompt-guard";
import type {
  CaseStatus,
  EvidenceBundleJson,
  FallbackMode,
  IocEntityType,
  VerdictLevel,
} from "@/lib/db/schema";

export interface WorkspaceIocItem {
  id?: string;
  entityType: IocEntityType;
  entityKey: string;
  entityDisplay: string;
}

export interface WorkspaceCaseWithIocs {
  id: string;
  maskedInputSummary: string;
  riskScore: number;
  verdict: VerdictLevel;
  fallbackMode: FallbackMode;
  evidenceBundle: EvidenceBundleJson;
  status: CaseStatus;
  createdAt: string | Date;
  iocs: WorkspaceIocItem[];
}

export type FraudCaseNodeData = {
  kind: "case";
  caseId: string;
  shortId: string;
  label: string;
  summary: string;
  verdict: VerdictLevel;
  riskScore: number;
  status: CaseStatus;
  iocCount: number;
};

export type FraudIocNodeData = {
  kind: "ioc";
  compositeKey: string;
  entityType: IocEntityType;
  entityKey: string;
  entityDisplay: string;
  label: string;
  degree: number;
  isHub: boolean;
  linkedCaseIds: string[];
};

export type FraudEntityGraphNodeData = FraudCaseNodeData | FraudIocNodeData;

export interface FraudEntityGraphNode {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: FraudEntityGraphNodeData;
}

export interface FraudEntityGraphEdge {
  id: string;
  source: string;
  target: string;
  animated: boolean;
  label?: string;
}

export interface FraudEntityGraphData {
  nodes: FraudEntityGraphNode[];
  edges: FraudEntityGraphEdge[];
  hubCount: number;
  totalCaseNodes: number;
  totalIocNodes: number;
}

const STATUS_PRIORITY: Record<CaseStatus, number> = {
  escalated: 0,
  open: 1,
  resolved: 2,
};

function toMillis(value: string | Date): number {
  if (value instanceof Date) return value.getTime();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function truncateSafe(value: string, maxChars: number): string {
  const clean = maskPiiText(value).replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1)}…`;
}

/**
 * Pure TypeScript builder converting PII-masked scan cases + IOCs into a
 * `@xyflow/react`-compatible 3-column Fraud Entity Graph (Cases | Hub IOCs | Leaf IOCs).
 */
export function buildFraudEntityGraph(
  casesWithIocs: readonly WorkspaceCaseWithIocs[],
  options?: { maxCases?: number; maxIocs?: number }
): FraudEntityGraphData {
  const maxCases = options?.maxCases ?? 30;
  const maxIocs = options?.maxIocs ?? 80;

  const prioritizedCases = [...casesWithIocs]
    .sort((a, b) => {
      const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (statusDiff !== 0) return statusDiff;
      return toMillis(b.createdAt) - toMillis(a.createdAt);
    })
    .slice(0, maxCases);

  interface AggregatedIoc {
    compositeKey: string;
    entityType: IocEntityType;
    entityKey: string;
    entityDisplay: string;
    linkedCaseIds: string[];
    linkedCaseSet: Set<string>;
  }

  const iocMap = new Map<string, AggregatedIoc>();
  const caseEdgePairs: Array<{ caseId: string; compositeKey: string }> = [];
  const edgeSeen = new Set<string>();

  for (const scanCase of prioritizedCases) {
    for (const ioc of scanCase.iocs) {
      const compositeKey = `${ioc.entityType}:${ioc.entityKey}`;
      const safeDisplay = truncateSafe(ioc.entityDisplay, 64);

      let agg = iocMap.get(compositeKey);
      if (!agg) {
        agg = {
          compositeKey,
          entityType: ioc.entityType,
          entityKey: ioc.entityKey,
          entityDisplay: safeDisplay,
          linkedCaseIds: [],
          linkedCaseSet: new Set<string>(),
        };
        iocMap.set(compositeKey, agg);
      }

      if (!agg.linkedCaseSet.has(scanCase.id)) {
        agg.linkedCaseSet.add(scanCase.id);
        agg.linkedCaseIds.push(scanCase.id);
      }

      const edgeKey = `${scanCase.id}->${compositeKey}`;
      if (!edgeSeen.has(edgeKey)) {
        edgeSeen.add(edgeKey);
        caseEdgePairs.push({ caseId: scanCase.id, compositeKey });
      }
    }
  }

  const sortedIocs = Array.from(iocMap.values())
    .sort((a, b) => {
      const degreeDiff = b.linkedCaseIds.length - a.linkedCaseIds.length;
      if (degreeDiff !== 0) return degreeDiff;
      return a.compositeKey.localeCompare(b.compositeKey);
    })
    .slice(0, maxIocs);

  const selectedIocKeys = new Set(sortedIocs.map((i) => i.compositeKey));
  const hubIocs = sortedIocs.filter((i) => i.linkedCaseIds.length >= 2);
  const leafIocs = sortedIocs.filter((i) => i.linkedCaseIds.length < 2);

  const nodes: FraudEntityGraphNode[] = [];

  prioritizedCases.forEach((scanCase, index) => {
    const shortId = scanCase.id.slice(0, 8);
    const safeSummary = truncateSafe(scanCase.maskedInputSummary, 72);
    nodes.push({
      id: `case:${scanCase.id}`,
      position: { x: 40, y: index * 108 },
      data: {
        kind: "case",
        caseId: scanCase.id,
        shortId,
        label: `[${scanCase.verdict} ${scanCase.riskScore}] #${shortId}`,
        summary: safeSummary,
        verdict: scanCase.verdict,
        riskScore: scanCase.riskScore,
        status: scanCase.status,
        iocCount: scanCase.iocs.length,
      },
    });
  });

  hubIocs.forEach((ioc, index) => {
    nodes.push({
      id: `ioc:${ioc.compositeKey}`,
      position: { x: 440, y: index * 104 },
      data: {
        kind: "ioc",
        compositeKey: ioc.compositeKey,
        entityType: ioc.entityType,
        entityKey: ioc.entityKey,
        entityDisplay: ioc.entityDisplay,
        label: `HUB (${ioc.linkedCaseIds.length}) · ${ioc.entityDisplay}`,
        degree: ioc.linkedCaseIds.length,
        isHub: true,
        linkedCaseIds: [...ioc.linkedCaseIds],
      },
    });
  });

  leafIocs.forEach((ioc, index) => {
    nodes.push({
      id: `ioc:${ioc.compositeKey}`,
      position: { x: 820, y: index * 96 },
      data: {
        kind: "ioc",
        compositeKey: ioc.compositeKey,
        entityType: ioc.entityType,
        entityKey: ioc.entityKey,
        entityDisplay: ioc.entityDisplay,
        label: ioc.entityDisplay,
        degree: ioc.linkedCaseIds.length,
        isHub: false,
        linkedCaseIds: [...ioc.linkedCaseIds],
      },
    });
  });

  const hubKeySet = new Set(hubIocs.map((i) => i.compositeKey));
  const edges: FraudEntityGraphEdge[] = caseEdgePairs
    .filter((pair) => selectedIocKeys.has(pair.compositeKey))
    .map((pair) => {
      const isHub = hubKeySet.has(pair.compositeKey);
      return {
        id: `edge:${pair.caseId}:${pair.compositeKey}`,
        source: `case:${pair.caseId}`,
        target: `ioc:${pair.compositeKey}`,
        animated: isHub,
      };
    });

  return {
    nodes,
    edges,
    hubCount: hubIocs.length,
    totalCaseNodes: prioritizedCases.length,
    totalIocNodes: sortedIocs.length,
  };
}
