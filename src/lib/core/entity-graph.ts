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
  activeDegree: number;
  isHub: boolean;
  isHighPrecision: boolean;
  precisionWeight: number;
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

export interface FraudCampaignPivotIoc {
  entityType: IocEntityType;
  entityKey: string;
  entityDisplay: string;
  degree: number;
}

export interface FraudCampaignCluster {
  id: string;
  caseIds: string[];
  caseCount: number;
  avgRiskScore: number;
  highPrecisionIocCount: number;
  pivotIoc: FraudCampaignPivotIoc;
}

export const SEMANTIC_CLUSTER_THRESHOLD = 0.82;

export interface FraudSemanticCluster {
  id: string;
  caseIds: string[];
  avgSimilarity: number;
  avgRiskScore: number;
}

export interface FraudEntityGraphData {
  nodes: FraudEntityGraphNode[];
  edges: FraudEntityGraphEdge[];
  hubCount: number;
  totalCaseNodes: number;
  totalIocNodes: number;
  campaigns: FraudCampaignCluster[];
  semanticClusters?: FraudSemanticCluster[];
}

const HIGH_PRECISION_IOC_TYPES = new Set<IocEntityType>([
  "bank_account",
  "phone",
  "domain",
]);

const PIVOT_TYPE_PRIORITY: Record<IocEntityType, number> = {
  bank_account: 0,
  domain: 1,
  phone: 2,
  bank_bin: 3,
  scam_pattern: 4,
};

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

function isValidSemanticVector(vec: unknown): vec is number[] {
  if (!Array.isArray(vec) || vec.length === 0) {
    return false;
  }
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const val = vec[i];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return false;
    }
    normSq += val * val;
  }
  return normSq > 0;
}

function cosineSimilarityVectors(
  a: readonly number[],
  b: readonly number[]
): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normASq = 0;
  let normBSq = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normASq += va * va;
    normBSq += vb * vb;
  }
  if (normASq <= 0 || normBSq <= 0) {
    return 0;
  }
  const sim = dot / (Math.sqrt(normASq) * Math.sqrt(normBSq));
  if (!Number.isFinite(sim)) {
    return 0;
  }
  return Math.max(-1, Math.min(1, sim));
}

function buildSemanticClusters(
  prioritizedCases: readonly WorkspaceCaseWithIocs[],
  caseById: ReadonlyMap<string, WorkspaceCaseWithIocs>
): FraudSemanticCluster[] {
  const vectorCases: Array<{ id: string; vec: number[] }> = [];
  for (const scanCase of prioritizedCases) {
    if (scanCase.status === "resolved" || scanCase.verdict === "ALLOW") {
      continue;
    }
    const vec = scanCase.evidenceBundle.semanticVector256;
    if (isValidSemanticVector(vec)) {
      vectorCases.push({ id: scanCase.id, vec });
    }
  }

  if (vectorCases.length < 2) {
    return [];
  }

  const adj = new Map<string, Array<{ targetId: string; sim: number }>>();
  for (let i = 0; i < vectorCases.length; i += 1) {
    const a = vectorCases[i]!;
    for (let j = i + 1; j < vectorCases.length; j += 1) {
      const b = vectorCases[j]!;
      if (a.vec.length !== b.vec.length) {
        continue;
      }
      const sim = cosineSimilarityVectors(a.vec, b.vec);
      if (sim >= SEMANTIC_CLUSTER_THRESHOLD) {
        const listA = adj.get(a.id) ?? [];
        listA.push({ targetId: b.id, sim });
        adj.set(a.id, listA);

        const listB = adj.get(b.id) ?? [];
        listB.push({ targetId: a.id, sim });
        adj.set(b.id, listB);
      }
    }
  }

  const visited = new Set<string>();
  const rawSemanticClusters: Array<Omit<FraudSemanticCluster, "id">> = [];

  for (const item of vectorCases) {
    if (visited.has(item.id) || !adj.has(item.id)) {
      continue;
    }

    const componentIds: string[] = [];
    const queue: string[] = [item.id];
    visited.add(item.id);
    let edgeSimSum = 0;
    let edgeCount = 0;
    const countedEdges = new Set<string>();

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      componentIds.push(currentId);
      for (const edge of adj.get(currentId) ?? []) {
        const pairKey =
          currentId < edge.targetId
            ? `${currentId}|${edge.targetId}`
            : `${edge.targetId}|${currentId}`;
        if (!countedEdges.has(pairKey)) {
          countedEdges.add(pairKey);
          edgeSimSum += edge.sim;
          edgeCount += 1;
        }
        if (!visited.has(edge.targetId)) {
          visited.add(edge.targetId);
          queue.push(edge.targetId);
        }
      }
    }

    if (componentIds.length < 2 || edgeCount === 0) {
      continue;
    }

    const totalRisk = componentIds.reduce(
      (sum, cid) => sum + (caseById.get(cid)?.riskScore ?? 0),
      0
    );

    rawSemanticClusters.push({
      caseIds: componentIds,
      avgSimilarity: Math.round((edgeSimSum / edgeCount) * 10_000) / 10_000,
      avgRiskScore: Math.round(totalRisk / componentIds.length),
    });
  }

  return rawSemanticClusters
    .sort((a, b) => {
      if (b.caseIds.length !== a.caseIds.length) {
        return b.caseIds.length - a.caseIds.length;
      }
      if (b.avgSimilarity !== a.avgSimilarity) {
        return b.avgSimilarity - a.avgSimilarity;
      }
      if (b.avgRiskScore !== a.avgRiskScore) {
        return b.avgRiskScore - a.avgRiskScore;
      }
      return (a.caseIds[0] ?? "").localeCompare(b.caseIds[0] ?? "");
    })
    .map((cluster, idx) => ({
      id: `SEMANTIC-${idx + 1}`,
      ...cluster,
    }));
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
    isHighPrecision: boolean;
    precisionWeight: number;
    linkedCaseIds: string[];
    linkedCaseSet: Set<string>;
    activeLinkedCaseIds: string[];
    activeLinkedCaseSet: Set<string>;
  }

  const iocMap = new Map<string, AggregatedIoc>();
  const caseEdgePairs: Array<{ caseId: string; compositeKey: string }> = [];
  const edgeSeen = new Set<string>();

  for (const scanCase of prioritizedCases) {
    const isUnresolved = scanCase.status !== "resolved";
    for (const ioc of scanCase.iocs) {
      const compositeKey = `${ioc.entityType}:${ioc.entityKey}`;
      const safeDisplay = truncateSafe(ioc.entityDisplay, 64);
      const isHighPrecision = HIGH_PRECISION_IOC_TYPES.has(ioc.entityType);

      let agg = iocMap.get(compositeKey);
      if (!agg) {
        agg = {
          compositeKey,
          entityType: ioc.entityType,
          entityKey: ioc.entityKey,
          entityDisplay: safeDisplay,
          isHighPrecision,
          precisionWeight: isHighPrecision ? 1.0 : 0.25,
          linkedCaseIds: [],
          linkedCaseSet: new Set<string>(),
          activeLinkedCaseIds: [],
          activeLinkedCaseSet: new Set<string>(),
        };
        iocMap.set(compositeKey, agg);
      }

      if (!agg.linkedCaseSet.has(scanCase.id)) {
        agg.linkedCaseSet.add(scanCase.id);
        agg.linkedCaseIds.push(scanCase.id);
      }

      if (isUnresolved && !agg.activeLinkedCaseSet.has(scanCase.id)) {
        agg.activeLinkedCaseSet.add(scanCase.id);
        agg.activeLinkedCaseIds.push(scanCase.id);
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
      const aQualifiesHub =
        a.isHighPrecision && a.activeLinkedCaseIds.length >= 2 ? 1 : 0;
      const bQualifiesHub =
        b.isHighPrecision && b.activeLinkedCaseIds.length >= 2 ? 1 : 0;
      if (bQualifiesHub !== aQualifiesHub) {
        return bQualifiesHub - aQualifiesHub;
      }
      const activeDegreeDiff =
        b.activeLinkedCaseIds.length - a.activeLinkedCaseIds.length;
      if (activeDegreeDiff !== 0) return activeDegreeDiff;
      const degreeDiff = b.linkedCaseIds.length - a.linkedCaseIds.length;
      if (degreeDiff !== 0) return degreeDiff;
      return a.compositeKey.localeCompare(b.compositeKey);
    })
    .slice(0, maxIocs);

  const selectedIocKeys = new Set(sortedIocs.map((i) => i.compositeKey));
  // Only High-Precision identity IOCs (bank_account, phone, domain) with >= 2 active (unresolved) cases qualify as Fraud Hubs
  const hubIocs = sortedIocs.filter(
    (i) => i.isHighPrecision && i.activeLinkedCaseIds.length >= 2
  );
  const leafIocs = sortedIocs.filter(
    (i) => !(i.isHighPrecision && i.activeLinkedCaseIds.length >= 2)
  );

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
        label: `HUB (${ioc.activeLinkedCaseIds.length}) · ${ioc.entityDisplay}`,
        degree: ioc.linkedCaseIds.length,
        activeDegree: ioc.activeLinkedCaseIds.length,
        isHub: true,
        isHighPrecision: ioc.isHighPrecision,
        precisionWeight: ioc.precisionWeight,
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
        activeDegree: ioc.activeLinkedCaseIds.length,
        isHub: false,
        isHighPrecision: ioc.isHighPrecision,
        precisionWeight: ioc.precisionWeight,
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

  // BFS Connected Components over unresolved risky cases (status !== "resolved" && verdict !== "ALLOW") & High-Precision IOCs
  const caseById = new Map(prioritizedCases.map((c) => [c.id, c]));
  const selectedIocMap = new Map(sortedIocs.map((i) => [i.compositeKey, i]));
  const riskyCaseToHighIocs = new Map<string, Set<string>>();
  const highIocToRiskyCases = new Map<string, Set<string>>();

  for (const pair of caseEdgePairs) {
    if (!selectedIocKeys.has(pair.compositeKey)) continue;
    const scanCase = caseById.get(pair.caseId);
    const ioc = selectedIocMap.get(pair.compositeKey);
    if (
      !scanCase ||
      scanCase.status === "resolved" ||
      scanCase.verdict === "ALLOW" ||
      !ioc?.isHighPrecision
    ) {
      continue;
    }

    let iocSet = riskyCaseToHighIocs.get(scanCase.id);
    if (!iocSet) {
      iocSet = new Set<string>();
      riskyCaseToHighIocs.set(scanCase.id, iocSet);
    }
    iocSet.add(ioc.compositeKey);

    let cSet = highIocToRiskyCases.get(ioc.compositeKey);
    if (!cSet) {
      cSet = new Set<string>();
      highIocToRiskyCases.set(ioc.compositeKey, cSet);
    }
    cSet.add(scanCase.id);
  }

  const visitedCases = new Set<string>();
  const rawClusters: Array<Omit<FraudCampaignCluster, "id">> = [];

  for (const scanCase of prioritizedCases) {
    if (visitedCases.has(scanCase.id) || !riskyCaseToHighIocs.has(scanCase.id)) {
      continue;
    }

    const componentCaseIds: string[] = [];
    const componentIocKeys = new Set<string>();
    const queue: Array<{ kind: "case" | "ioc"; id: string }> = [
      { kind: "case", id: scanCase.id },
    ];
    visitedCases.add(scanCase.id);
    const visitedIocsInRun = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.kind === "case") {
        componentCaseIds.push(current.id);
        for (const iocKey of riskyCaseToHighIocs.get(current.id) ?? []) {
          componentIocKeys.add(iocKey);
          if (!visitedIocsInRun.has(iocKey)) {
            visitedIocsInRun.add(iocKey);
            queue.push({ kind: "ioc", id: iocKey });
          }
        }
      } else {
        for (const nextCaseId of highIocToRiskyCases.get(current.id) ?? []) {
          if (!visitedCases.has(nextCaseId)) {
            visitedCases.add(nextCaseId);
            queue.push({ kind: "case", id: nextCaseId });
          }
        }
      }
    }

    if (componentCaseIds.length < 2 || componentIocKeys.size === 0) {
      continue;
    }

    const candidatePivots = Array.from(componentIocKeys)
      .map((compositeKey) => {
        const agg = selectedIocMap.get(compositeKey)!;
        const clusterDegree = highIocToRiskyCases.get(compositeKey)?.size ?? 0;
        return {
          compositeKey,
          entityType: agg.entityType,
          entityKey: agg.entityKey,
          entityDisplay: agg.entityDisplay,
          degree: clusterDegree,
        };
      })
      .sort((a, b) => {
        if (b.degree !== a.degree) return b.degree - a.degree;
        const prioDiff =
          PIVOT_TYPE_PRIORITY[a.entityType] - PIVOT_TYPE_PRIORITY[b.entityType];
        if (prioDiff !== 0) return prioDiff;
        return a.compositeKey.localeCompare(b.compositeKey);
      });

    const bestPivot = candidatePivots[0]!;
    const totalScore = componentCaseIds.reduce(
      (sum, cid) => sum + (caseById.get(cid)?.riskScore ?? 0),
      0
    );

    rawClusters.push({
      caseIds: componentCaseIds,
      caseCount: componentCaseIds.length,
      avgRiskScore: Math.round(totalScore / componentCaseIds.length),
      highPrecisionIocCount: componentIocKeys.size,
      pivotIoc: {
        entityType: bestPivot.entityType,
        entityKey: bestPivot.entityKey,
        entityDisplay: bestPivot.entityDisplay,
        degree: bestPivot.degree,
      },
    });
  }

  const campaigns: FraudCampaignCluster[] = rawClusters
    .sort((a, b) => {
      if (b.caseCount !== a.caseCount) return b.caseCount - a.caseCount;
      if (b.avgRiskScore !== a.avgRiskScore) return b.avgRiskScore - a.avgRiskScore;
      return a.pivotIoc.entityDisplay.localeCompare(b.pivotIoc.entityDisplay);
    })
    .map((cluster, idx) => ({
      id: `CAMPAIGN-${idx + 1}`,
      ...cluster,
    }));

  const semanticClusters = buildSemanticClusters(prioritizedCases, caseById);

  return {
    nodes,
    edges,
    hubCount: hubIocs.length,
    totalCaseNodes: prioritizedCases.length,
    totalIocNodes: sortedIocs.length,
    campaigns,
    semanticClusters,
  };
}
