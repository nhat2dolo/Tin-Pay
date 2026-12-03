import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { POST as escalatePost } from "@/app/api/cases/[id]/escalate/route";
import { POST as resolveCasePost } from "@/app/api/workspace/cases/[id]/resolve/route";
import { POST as resolveBatchPost } from "@/app/api/workspace/cases/resolve-batch/route";
import { GET as overviewGet } from "@/app/api/workspace/overview/route";
import { POST as approveRulePost } from "@/app/api/workspace/rules/approve/route";
import { POST as backtestRulePost } from "@/app/api/workspace/rules/backtest/route";
import { POST as archiveRulePost } from "@/app/api/workspace/rules/[id]/archive/route";
import { POST as seedPost } from "@/app/api/workspace/seed/route";
import {
  DELETE as sessionDelete,
  GET as sessionGet,
  POST as sessionPost,
} from "@/app/api/workspace/session/route";
import { DEMO_SCENARIOS } from "@/lib/client/demo-scenarios";
import type { HistoricalTransactionInput } from "@/lib/core/backtest";
import {
  buildFraudEntityGraph,
  type WorkspaceCaseWithIocs,
  type WorkspaceIocItem,
} from "@/lib/core/entity-graph";
import {
  buildOpsSessionSetCookieHeader,
  createOpsSessionToken,
  getOpsSessionFromRequest,
  hashAuditIp,
  isAllowedOpsWebhookUrl,
  isTrustedOrigin,
  matchOpsPasscode,
  OPS_SESSION_COOKIE_NAME,
  parseOpsPasscodeEntries,
  verifyOpsPasscode,
  verifyOpsSessionToken,
} from "@/lib/core/ops-session";
import { computeIocKey } from "@/lib/core/prompt-guard";
import { resetRateLimitStore } from "@/lib/core/rate-limit";
import { evaluateTier1Scan, type ActiveFraudRule } from "@/lib/core/rule-engine";
import { extractBankBinFromDisplay } from "@/components/workspace/types";
import {
  extractDeterministicRuleCandidates,
  proposeAndBacktestRules,
  PROPOSER_GEMINI_TIMEOUT_MS,
  validateRulePatternValue,
} from "@/lib/core/rule-proposer";
import type { FraudRuleRow, OpsAuditEventType } from "@/lib/db/schema";
import { buildSeedDataset } from "@/lib/db/seed-data";

const { mockGenerateContent, inMemoryStore } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
  inMemoryStore: {
    cases: new Map<string, WorkspaceCaseWithIocs>(),
    rules: new Map<string, FraudRuleRow>(),
    historicalTxs: [] as HistoricalTransactionInput[],
    auditLogs: [] as Array<{
      eventType: OpsAuditEventType;
      actorLabel: string;
      ipHash: string;
      userAgent: string | null;
      success: boolean;
      createdAt: Date;
    }>,
    caseCounter: 0,
    ruleCounter: 0,
  },
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
    };
  },
  ThinkingLevel: {
    THINKING_LEVEL_UNSPECIFIED: "THINKING_LEVEL_UNSPECIFIED",
    MINIMAL: "MINIMAL",
    LOW: "LOW",
    MEDIUM: "MEDIUM",
    HIGH: "HIGH",
  },
}));

vi.mock("@/lib/db/queries", () => {
  return {
    getActiveFraudRules: vi.fn(async (): Promise<ActiveFraudRule[]> => {
      return Array.from(inMemoryStore.rules.values())
        .filter((r) => r.status === "active")
        .map((r) => ({
          id: r.id,
          name: r.name,
          status: r.status,
          patternType: r.patternType,
          patternValue: r.patternValue,
          action: r.action,
        }));
    }),
    getIocSightings: vi.fn(async () => []),
    persistScanCaseWithIocs: vi.fn(async (params) => {
      inMemoryStore.caseCounter += 1;
      const suffix = String(inMemoryStore.caseCounter).padStart(12, "0");
      const caseId = `aaaaaaaa-aaaa-4aaa-8aaa-${suffix}`;
      const createdAt = new Date();
      const status = params.status ?? "open";
      inMemoryStore.cases.set(caseId, {
        id: caseId,
        maskedInputSummary: params.maskedInputSummary,
        riskScore: params.riskScore,
        verdict: params.verdict,
        fallbackMode: params.fallbackMode,
        evidenceBundle: params.evidenceBundle,
        status,
        createdAt,
        iocs: params.iocs.map((ioc: WorkspaceIocItem) => ({ ...ioc })),
      });
      return { caseId, status, createdAt };
    }),
    escalateScanCase: vi.fn(async (caseId: string) => {
      const existing = inMemoryStore.cases.get(caseId);
      if (!existing) return { outcome: "not_found" as const };
      if (existing.status === "resolved") {
        return {
          outcome: "already_resolved" as const,
          caseId,
          status: "resolved" as const,
        };
      }
      const alreadyEscalated = existing.status === "escalated";
      existing.status = "escalated";
      return {
        outcome: "escalated" as const,
        caseId,
        status: "escalated" as const,
        alreadyEscalated,
        verdict: existing.verdict,
        riskScore: existing.riskScore,
        createdAt:
          existing.createdAt instanceof Date
            ? existing.createdAt
            : new Date(existing.createdAt),
      };
    }),
    seedDatabaseIdempotent: vi.fn(async () => {
      const seed = buildSeedDataset();
      inMemoryStore.historicalTxs = seed.transactions.map((tx) => ({ ...tx }));
      for (const rule of seed.rules) {
        if (!inMemoryStore.rules.has(rule.id)) {
          inMemoryStore.rules.set(rule.id, {
            id: rule.id,
            name: rule.name,
            status: rule.status,
            patternType: rule.patternType,
            patternValue: rule.patternValue,
            action: rule.action,
            sourceCaseId: null,
            backtestSummary: null,
            approvedBy: null,
            approvedAt: null,
            createdAt: new Date(),
          });
        }
      }
      return {
        transactionsSeeded: seed.transactions.length,
        rulesSeeded: seed.rules.length,
      };
    }),
    getWorkspaceSnapshot: vi.fn(async () => {
      const cases = Array.from(inMemoryStore.cases.values());
      const rules = Array.from(inMemoryStore.rules.values());
      return {
        cases,
        rules,
        stats: {
          totalCases: cases.length,
          escalatedCount: cases.filter((c) => c.status === "escalated").length,
          openCount: cases.filter((c) => c.status === "open").length,
          resolvedCount: cases.filter((c) => c.status === "resolved").length,
          activeRulesCount: rules.filter((r) => r.status === "active").length,
          draftRulesCount: rules.filter((r) => r.status === "draft").length,
          archivedRulesCount: rules.filter((r) => r.status === "archived").length,
          historicalTxCount: inMemoryStore.historicalTxs.length,
        },
      };
    }),
    getScanCaseWithIocsById: vi.fn(async (caseId: string) => {
      return inMemoryStore.cases.get(caseId) ?? null;
    }),
    getHistoricalTransactionsForBacktest: vi.fn(async () => {
      return [...inMemoryStore.historicalTxs];
    }),
    approveFraudRule: vi.fn(async (params) => {
      const now = new Date();
      if (params.ruleId) {
        const existing = inMemoryStore.rules.get(params.ruleId);
        if (!existing) return { outcome: "not_found" as const };
        const updated: FraudRuleRow = {
          ...existing,
          name: params.name,
          status: "active",
          patternType: params.patternType,
          patternValue: params.patternValue,
          action: params.action,
          backtestSummary: params.backtestSummary,
          approvedBy: params.approvedBy,
          approvedAt: now,
          sourceCaseId:
            params.sourceCaseId !== undefined
              ? params.sourceCaseId
              : existing.sourceCaseId,
        };
        inMemoryStore.rules.set(existing.id, updated);
        return { outcome: "approved" as const, rule: updated, updatedExisting: true };
      }

      const dup = Array.from(inMemoryStore.rules.values()).find(
        (r) =>
          r.patternType === params.patternType &&
          r.patternValue === params.patternValue
      );
      if (dup) {
        const updated: FraudRuleRow = {
          ...dup,
          name: params.name,
          status: "active",
          action: params.action,
          backtestSummary: params.backtestSummary,
          approvedBy: params.approvedBy,
          approvedAt: now,
          sourceCaseId:
            params.sourceCaseId !== undefined ? params.sourceCaseId : dup.sourceCaseId,
        };
        inMemoryStore.rules.set(dup.id, updated);
        return { outcome: "approved" as const, rule: updated, updatedExisting: true };
      }

      inMemoryStore.ruleCounter += 1;
      const suffix = String(inMemoryStore.ruleCounter).padStart(12, "0");
      const newRule: FraudRuleRow = {
        id: `bbbbbbbb-bbbb-4bbb-8bbb-${suffix}`,
        name: params.name,
        status: "active",
        patternType: params.patternType,
        patternValue: params.patternValue,
        action: params.action,
        sourceCaseId: params.sourceCaseId ?? null,
        backtestSummary: params.backtestSummary,
        approvedBy: params.approvedBy,
        approvedAt: now,
        createdAt: now,
      };
      inMemoryStore.rules.set(newRule.id, newRule);
      return { outcome: "approved" as const, rule: newRule, updatedExisting: false };
    }),
    archiveFraudRule: vi.fn(async (ruleId: string) => {
      const existing = inMemoryStore.rules.get(ruleId);
      if (!existing) return { outcome: "not_found" as const };
      const alreadyArchived = existing.status === "archived";
      existing.status = "archived";
      return {
        outcome: "archived" as const,
        ruleId,
        status: "archived" as const,
        alreadyArchived,
      };
    }),
    resolveScanCase: vi.fn(async (caseId: string) => {
      const existing = inMemoryStore.cases.get(caseId);
      if (!existing) return { outcome: "not_found" as const };
      const alreadyResolved = existing.status === "resolved";
      existing.status = "resolved";
      return {
        outcome: "resolved" as const,
        caseId,
        status: "resolved" as const,
        alreadyResolved,
      };
    }),
    resolveScanCasesBatch: vi.fn(async (caseIds: readonly string[]) => {
      const resolvedIds: string[] = [];
      for (const caseId of new Set(caseIds)) {
        const existing = inMemoryStore.cases.get(caseId);
        if (existing && existing.status !== "resolved") {
          existing.status = "resolved";
          resolvedIds.push(caseId);
        }
      }
      return { resolvedIds, resolvedCount: resolvedIds.length };
    }),
    recordOpsAuditLog: vi.fn(async (params) => {
      inMemoryStore.auditLogs.push({
        eventType: params.eventType,
        actorLabel: params.actorLabel,
        ipHash: params.ipHash,
        userAgent: params.userAgent ?? null,
        success: params.success,
        createdAt: new Date(),
      });
      return true;
    }),
  };
});

const ORIGINAL_IOC_HMAC_SECRET = process.env.IOC_HMAC_SECRET;
const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
const ORIGINAL_GEMINI_KEY = process.env.GEMINI_API_KEY;

function restoreEnv(key: string, value: string | undefined): void {
  const envMap = process.env as Record<string, string | undefined>;
  if (value === undefined) {
    delete envMap[key];
  } else {
    envMap[key] = value;
  }
}

function extractCookieValue(setCookieHeader: string | null): string {
  if (!setCookieHeader) throw new Error("Missing Set-Cookie header");
  const firstSegment = setCookieHeader.split(";")[0] ?? "";
  return firstSegment;
}

beforeEach(() => {
  resetRateLimitStore();
  mockGenerateContent.mockReset();
  inMemoryStore.cases.clear();
  inMemoryStore.rules.clear();
  inMemoryStore.auditLogs = [];
  inMemoryStore.caseCounter = 0;
  inMemoryStore.ruleCounter = 0;

  const seed = buildSeedDataset();
  inMemoryStore.historicalTxs = seed.transactions.map((tx) => ({ ...tx }));
  for (const rule of seed.rules) {
    inMemoryStore.rules.set(rule.id, {
      id: rule.id,
      name: rule.name,
      status: rule.status,
      patternType: rule.patternType,
      patternValue: rule.patternValue,
      action: rule.action,
      sourceCaseId: null,
      backtestSummary: null,
      approvedBy: null,
      approvedAt: null,
      createdAt: new Date(),
    });
  }

  delete (process.env as Record<string, string | undefined>).GEMINI_API_KEY;
});

afterEach(() => {
  restoreEnv("IOC_HMAC_SECRET", ORIGINAL_IOC_HMAC_SECRET);
  restoreEnv("NODE_ENV", ORIGINAL_NODE_ENV);
  restoreEnv("GEMINI_API_KEY", ORIGINAL_GEMINI_KEY);
  vi.restoreAllMocks();
});

describe("Slice 3 — HMAC Ops Session Cookie & Fail-Closed Auth", () => {
  it("signs, verifies, and rejects tampered/expired tokens and fails closed in production without secret", () => {
    const nowSec = 1_800_000_000;
    const { token, session } = createOpsSessionToken("Analyst Minh Nhat", {
      nowSec,
    });
    expect(session.role).toBe("fraud_analyst");
    expect(session.sub).toBe("Analyst Minh Nhat");

    const verified = verifyOpsSessionToken(token, { nowSec: nowSec + 60 });
    expect(verified?.sub).toBe("Analyst Minh Nhat");

    // Tampered signature rejected
    const [payloadB64, sigHex] = token.split(".");
    const tamperedSig = `${payloadB64}.${sigHex!.slice(0, -2)}ff`;
    expect(verifyOpsSessionToken(tamperedSig, { nowSec })).toBeNull();

    // Expired token rejected
    expect(
      verifyOpsSessionToken(token, { nowSec: nowSec + 8 * 60 * 60 + 1 })
    ).toBeNull();

    // Fail-closed when NODE_ENV === "production" and IOC_HMAC_SECRET missing
    delete (process.env as Record<string, string | undefined>).IOC_HMAC_SECRET;
    expect(() =>
      createOpsSessionToken("Analyst Prod", { nodeEnv: "production" })
    ).toThrow(/IOC_HMAC_SECRET/i);
    expect(
      verifyOpsSessionToken(token, { nodeEnv: "production", nowSec })
    ).toBeNull();

    // Cookie flags check
    const devCookie = buildOpsSessionSetCookieHeader(token, {
      nodeEnv: "development",
    });
    expect(devCookie).toContain(`${OPS_SESSION_COOKIE_NAME}=`);
    expect(devCookie).toContain("HttpOnly");
    expect(devCookie).toContain("SameSite=Lax");
    expect(devCookie).toContain("Path=/");
    expect(devCookie).not.toContain("Secure");

    const prodCookie = buildOpsSessionSetCookieHeader(token, {
      nodeEnv: "production",
    });
    expect(prodCookie).toContain("Secure");

    const req = new Request("http://localhost/api/workspace/overview", {
      headers: {
        cookie: `other=1; ${OPS_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      },
    });
    expect(getOpsSessionFromRequest(req, { nowSec })?.sub).toBe(
      "Analyst Minh Nhat"
    );
  });

  it("blocks unauthenticated calls to all protected /api/workspace/* routes (401) and rate limits session sign-in (429)", async () => {
    const validUuid = "11111111-1111-4111-8111-111111111111";

    expect(
      (
        await overviewGet(
          new Request("http://localhost/api/workspace/overview")
        )
      ).status
    ).toBe(401);
    expect(
      (
        await seedPost(
          new Request("http://localhost/api/workspace/seed", { method: "POST" })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await backtestRulePost(
          new Request("http://localhost/api/workspace/rules/backtest", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ caseId: validUuid }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await approveRulePost(
          new Request("http://localhost/api/workspace/rules/approve", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              name: "Test rule",
              patternType: "domain",
              patternValue: "evil.top",
              action: "BLOCK",
            }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await archiveRulePost(
          new Request(`http://localhost/api/workspace/rules/${validUuid}/archive`, {
            method: "POST",
          }),
          { params: Promise.resolve({ id: validUuid }) }
        )
      ).status
    ).toBe(401);
    expect(
      (
        await resolveCasePost(
          new Request(`http://localhost/api/workspace/cases/${validUuid}/resolve`, {
            method: "POST",
          }),
          { params: Promise.resolve({ id: validUuid }) }
        )
      ).status
    ).toBe(401);

    // Tampered cookie returns 401
    expect(
      (
        await overviewGet(
          new Request("http://localhost/api/workspace/overview", {
            headers: { cookie: `${OPS_SESSION_COOKIE_NAME}=forged.0000` },
          })
        )
      ).status
    ).toBe(401);

    // Rate limit test on POST /api/workspace/session (15/min, 16th -> 429)
    for (let i = 0; i < 15; i += 1) {
      const ok = await sessionPost(
        new Request("http://localhost/api/workspace/session", {
          method: "POST",
          headers: { "x-real-ip": "198.51.100.77" },
        })
      );
      expect(ok.status).toBe(200);
    }
    const throttled = await sessionPost(
      new Request("http://localhost/api/workspace/session", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.77" },
      })
    );
    expect(throttled.status).toBe(429);

    // DELETE clears cookie
    const delRes = await sessionDelete(
      new Request("http://localhost/api/workspace/session", {
        method: "DELETE",
      })
    );
    expect(delRes.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("Slice 3 — Fraud Entity Graph & Deterministic/AI Rule Proposer", () => {
  it("builds Fraud Entity Graph highlighting Hub IOCs (degree >= 2) with zero PII leaks", () => {
    const sharedAccountKey = computeIocKey("bank_account", "970422:880011223344");
    const sharedDomain = "vneid-capnhat.top";
    const dummyTier1 = evaluateTier1Scan({ text: "test" });

    const cases: WorkspaceCaseWithIocs[] = [
      {
        id: "11111111-1111-4111-8111-000000000001",
        maskedInputSummary: "Can bo cong an 0912345678 dinh danh VNeID",
        riskScore: 92,
        verdict: "BLOCK",
        fallbackMode: "deterministic_tier1",
        evidenceBundle: dummyTier1.evidenceBundle,
        status: "escalated",
        createdAt: new Date("2026-11-26T10:00:00Z"),
        iocs: [
          {
            entityType: "bank_account",
            entityKey: sharedAccountKey,
            entityDisplay: "MB · ****3344",
          },
          {
            entityType: "domain",
            entityKey: computeIocKey("domain", sharedDomain),
            entityDisplay: sharedDomain,
          },
        ],
      },
      {
        id: "11111111-1111-4111-8111-000000000002",
        maskedInputSummary: "Thong bao phong toa tai khoan",
        riskScore: 85,
        verdict: "BLOCK",
        fallbackMode: "none",
        evidenceBundle: dummyTier1.evidenceBundle,
        status: "open",
        createdAt: new Date("2026-11-26T10:05:00Z"),
        iocs: [
          {
            entityType: "bank_account",
            entityKey: sharedAccountKey,
            entityDisplay: "MB · ****3344",
          },
        ],
      },
    ];

    const graph = buildFraudEntityGraph(cases);
    expect(graph.totalCaseNodes).toBe(2);
    expect(graph.totalIocNodes).toBe(2);
    expect(graph.hubCount).toBe(1);
    expect(graph.edges).toHaveLength(3);

    const hubNode = graph.nodes.find(
      (n) => n.data.kind === "ioc" && n.data.isHub
    );
    expect(hubNode).toBeDefined();
    if (hubNode?.data.kind === "ioc") {
      expect(hubNode.data.degree).toBe(2);
      expect(hubNode.data.linkedCaseIds).toHaveLength(2);
    }

    const serialized = JSON.stringify(graph);
    expect(serialized).not.toContain("0912345678");
    expect(serialized).not.toContain("880011223344");
  });

  it("extracts exact entityKey for HMAC types and entityDisplay for domain/scam_pattern, hitting 0% FPR on Demo #2", async () => {
    const demo2 = DEMO_SCENARIOS.find((d) => d.id === "scam-shipper-zeroday")!;
    const tier1 = evaluateTier1Scan({
      rawQrPayload: demo2.rawQrPayload,
      text: demo2.text,
      amountVnd: demo2.amountVnd,
    });

    const scanCase: WorkspaceCaseWithIocs = {
      id: "33333333-3333-4333-8333-333333333333",
      maskedInputSummary: tier1.maskedInputSummary,
      riskScore: tier1.riskScore,
      verdict: tier1.verdict,
      fallbackMode: tier1.fallbackMode,
      evidenceBundle: tier1.evidenceBundle,
      status: "escalated",
      createdAt: new Date(),
      iocs: [
        ...tier1.iocs,
        {
          entityType: "domain",
          entityKey: computeIocKey("domain", "shipper-huythe.top"),
          entityDisplay: "shipper-huythe.top",
        },
        {
          entityType: "phone",
          entityKey: computeIocKey("phone", "0988777666"),
          entityDisplay: "098****666",
        },
      ],
    };

    const candidates = extractDeterministicRuleCandidates(scanCase);
    expect(candidates.length).toBe(3);

    const expectedAcctHmac = computeIocKey(
      "bank_account",
      "970422:889900776655"
    );
    const bankCand = candidates.find(
      (c) => c.patternType === "bank_account_hmac"
    );
    expect(bankCand?.patternValue).toBe(expectedAcctHmac);

    const domainCand = candidates.find((c) => c.patternType === "domain");
    expect(domainCand?.patternValue).toBe("shipper-huythe.top");

    const purposeCand = candidates.find(
      (c) => c.patternType === "qr_purpose_keyword"
    );
    expect(purposeCand?.patternValue).toBe("huy the hoi vien");

    const seed = buildSeedDataset();
    const proposal = await proposeAndBacktestRules({
      scanCase,
      historicalTransactions: seed.transactions,
      existingActiveRules: seed.rules.filter((r) => r.status === "active"),
    });

    expect(proposal.advisoryTier).toBe("deterministic");
    const evaluatedPurpose = proposal.candidates.find(
      (c) => c.patternType === "qr_purpose_keyword"
    );
    expect(evaluatedPurpose?.backtest.newlyCaughtScams).toBe(3);
    expect(evaluatedPurpose?.backtest.falsePositives).toBe(0);
    expect(evaluatedPurpose?.backtest.falsePositiveRate).toBe(0);

    // Optional Gemini timeout/error falls back cleanly to deterministic
    process.env.GEMINI_API_KEY = "fake-key-for-fallback";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGenerateContent.mockRejectedValueOnce(new Error("503 Unavailable"));
    const withAiFailure = await proposeAndBacktestRules({
      scanCase,
      historicalTransactions: seed.transactions,
      existingActiveRules: [],
    });
    expect(withAiFailure.advisoryTier).toBe("deterministic");
  });

  it("enforces <4 char keyword guard, HMAC hex check, and >10% FPR confirmation guard on POST /api/workspace/rules/approve", async () => {
    const sessRes = await sessionPost(
      new Request("http://localhost/api/workspace/session", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.80" },
      })
    );
    const cookie = extractCookieValue(sessRes.headers.get("set-cookie"));

    expect(validateRulePatternValue("qr_purpose_keyword", "abc").ok).toBe(false);
    expect(validateRulePatternValue("domain_keyword", "xyz").ok).toBe(false);

    // Short <4 char keyword rejected with 400 PATTERN_VALUE_TOO_SHORT
    const shortRes = await approveRulePost(
      new Request("http://localhost/api/workspace/rules/approve", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
          "x-real-ip": "198.51.100.80",
        },
        body: JSON.stringify({
          name: "Too short keyword",
          patternType: "qr_purpose_keyword",
          patternValue: "phi",
          action: "BLOCK",
        }),
      })
    );
    expect(shortRes.status).toBe(400);
    expect(await shortRes.json()).toMatchObject({
      error: "PATTERN_VALUE_TOO_SHORT",
    });

    // Fake non-64-char HMAC rejected
    const badHmacRes = await approveRulePost(
      new Request("http://localhost/api/workspace/rules/approve", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
          "x-real-ip": "198.51.100.80",
        },
        body: JSON.stringify({
          name: "Fake HMAC",
          patternType: "bank_account_hmac",
          patternValue: "not-a-sha256-hex",
          action: "BLOCK",
        }),
      })
    );
    expect(badHmacRes.status).toBe(400);
    expect(await badHmacRes.json()).toMatchObject({
      error: "INVALID_HMAC_PATTERN_VALUE",
    });

    // Broad VCB BIN 970436 blocks 3/20 clean txs (15% > 10%) -> blocked unless confirmed
    const highFprRes = await approveRulePost(
      new Request("http://localhost/api/workspace/rules/approve", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
          "x-real-ip": "198.51.100.80",
        },
        body: JSON.stringify({
          name: "Broad VCB BIN 970436",
          patternType: "bank_bin",
          patternValue: "970436",
          action: "WARN",
        }),
      })
    );
    expect(highFprRes.status).toBe(400);
    const highFprBody = (await highFprRes.json()) as {
      error: string;
      falsePositiveRate: number;
      falsePositives: number;
    };
    expect(highFprBody.error).toBe("HIGH_FALSE_POSITIVE_GUARD");
    expect(highFprBody.falsePositiveRate).toBeGreaterThan(0.1);
    expect(highFprBody.falsePositives).toBeGreaterThanOrEqual(3);

    // Confirmed override succeeds
    const confirmedRes = await approveRulePost(
      new Request("http://localhost/api/workspace/rules/approve", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
          "x-real-ip": "198.51.100.80",
        },
        body: JSON.stringify({
          name: "Broad VCB BIN 970436",
          patternType: "bank_bin",
          patternValue: "970436",
          action: "WARN",
          confirmHighFalsePositive: true,
        }),
      })
    );
    expect(confirmedRes.status).toBe(200);
  });
});

describe("Slice 3 — E2E Closed Loop (Surface 1 COOLING_OFF -> Escalate -> Surface 2 Backtest/Approve -> Surface 1 BLOCK)", () => {
  it("blocks Zero-Day Mule Demo #2 immediately after Fraud Ops approves rule and cleans up on archive/resolve", async () => {
    const demo2 = DEMO_SCENARIOS.find((d) => d.id === "scam-shipper-zeroday")!;

    // 1. Initial Surface 1 scan on Demo #2 -> COOLING_OFF (not in active rules)
    const scan1Res = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "198.51.100.90",
        },
        body: JSON.stringify({
          rawQrPayload: demo2.rawQrPayload,
          text: demo2.text,
          amountVnd: demo2.amountVnd,
          locale: "vi",
        }),
      })
    );
    expect(scan1Res.status).toBe(200);
    const scan1 = (await scan1Res.json()) as {
      caseId: string;
      verdict: string;
      matchedRuleIds: string[];
    };
    expect(scan1.verdict).toBe("COOLING_OFF");
    expect(scan1.matchedRuleIds).toHaveLength(0);

    // 2. Victim/Tester escalates case to Surface 2
    const escalateRes = await escalatePost(
      new Request(`http://localhost/api/cases/${scan1.caseId}/escalate`, {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.90" },
      }),
      { params: Promise.resolve({ id: scan1.caseId }) }
    );
    expect(escalateRes.status).toBe(200);

    // 3. Analyst signs in 1-Click on Surface 2
    const signInRes = await sessionPost(
      new Request("http://localhost/api/workspace/session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "198.51.100.91",
        },
        body: JSON.stringify({ analystName: "Fraud Ops Lead" }),
      })
    );
    expect(signInRes.status).toBe(200);
    const cookie = extractCookieValue(signInRes.headers.get("set-cookie"));

    const sessionCheck = await (
      await sessionGet(
        new Request("http://localhost/api/workspace/session", {
          headers: { cookie },
        })
      )
    ).json();
    expect(sessionCheck.authenticated).toBe(true);

    // 4. Overview shows escalated case and Entity Graph
    const overviewRes = await overviewGet(
      new Request("http://localhost/api/workspace/overview", {
        headers: { cookie, "x-real-ip": "198.51.100.91" },
      })
    );
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as {
      cases: Array<{ id: string; status: string }>;
      stats: { escalatedCount: number };
      graph: { nodes: unknown[] };
    };
    expect(overview.stats.escalatedCount).toBe(1);
    expect(overview.cases.some((c) => c.id === scan1.caseId && c.status === "escalated")).toBe(true);
    expect(overview.graph.nodes.length).toBeGreaterThan(0);

    // 5. Backtest proposal on escalated Zero-Day case
    const backtestRes = await backtestRulePost(
      new Request("http://localhost/api/workspace/rules/backtest", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
          "x-real-ip": "198.51.100.91",
        },
        body: JSON.stringify({ caseId: scan1.caseId, locale: "vi" }),
      })
    );
    expect(backtestRes.status).toBe(200);
    const backtestBody = (await backtestRes.json()) as {
      candidates: Array<{
        name: string;
        patternType: string;
        patternValue: string;
        action: string;
        backtest: { falsePositiveRate: number; newlyCaughtScams: number };
      }>;
    };
    const muleCandidate = backtestBody.candidates.find(
      (c) => c.patternType === "bank_account_hmac"
    );
    expect(muleCandidate).toBeDefined();
    expect(muleCandidate!.patternValue).toBe(
      computeIocKey("bank_account", "970422:889900776655")
    );
    expect(muleCandidate!.backtest.falsePositiveRate).toBe(0);

    // 6. Approve mule bank_account_hmac rule LIVE
    const approveRes = await approveRulePost(
      new Request("http://localhost/api/workspace/rules/approve", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
          "x-real-ip": "198.51.100.91",
        },
        body: JSON.stringify({
          name: muleCandidate!.name,
          patternType: muleCandidate!.patternType,
          patternValue: muleCandidate!.patternValue,
          action: muleCandidate!.action,
          sourceCaseId: scan1.caseId,
        }),
      })
    );
    expect(approveRes.status).toBe(200);
    const approvedBody = (await approveRes.json()) as {
      ok: boolean;
      rule: { id: string; status: string };
    };
    expect(approvedBody.rule.status).toBe("active");

    // 7. Re-scan Demo #2 on Surface 1 -> INSTANT BLOCK (< 50ms Tier 1 Short-Circuit, 0 Gemini calls!)
    process.env.GEMINI_API_KEY = "should-not-be-called";
    mockGenerateContent.mockClear();

    const scan2Res = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "198.51.100.90",
        },
        body: JSON.stringify({
          rawQrPayload: demo2.rawQrPayload,
          text: demo2.text,
          amountVnd: demo2.amountVnd,
          locale: "vi",
        }),
      })
    );
    expect(scan2Res.status).toBe(200);
    const scan2 = (await scan2Res.json()) as {
      verdict: string;
      riskScore: number;
      tierUsed: string;
      fallbackReason: string;
      matchedRuleIds: string[];
    };
    expect(scan2.verdict).toBe("BLOCK");
    expect(scan2.riskScore).toBeGreaterThanOrEqual(90);
    expect(scan2.tierUsed).toBe("tier1_short_circuit");
    expect(scan2.fallbackReason).toBe("active_rule_short_circuit");
    expect(scan2.matchedRuleIds).toContain(approvedBody.rule.id);
    expect(mockGenerateContent).toHaveBeenCalledTimes(0);

    // 8. Archive rule & Resolve case cleanly for demo reset
    const archiveRes = await archiveRulePost(
      new Request(
        `http://localhost/api/workspace/rules/${approvedBody.rule.id}/archive`,
        {
          method: "POST",
          headers: { cookie, "x-real-ip": "198.51.100.91" },
        }
      ),
      { params: Promise.resolve({ id: approvedBody.rule.id }) }
    );
    expect(archiveRes.status).toBe(200);

    const resolveRes = await resolveCasePost(
      new Request(
        `http://localhost/api/workspace/cases/${scan1.caseId}/resolve`,
        {
          method: "POST",
          headers: { cookie, "x-real-ip": "198.51.100.91" },
        }
      ),
      { params: Promise.resolve({ id: scan1.caseId }) }
    );
    expect(resolveRes.status).toBe(200);
    expect(inMemoryStore.cases.get(scan1.caseId)?.status).toBe("resolved");
  });
});

describe("Slice 3.1 — Live-Test Hardening & Safeguards", () => {
  it("extracts pure 6-digit BIN from bank_bin display strings", () => {
    expect(extractBankBinFromDisplay("MB (970422)")).toBe("970422");
    expect(extractBankBinFromDisplay("VCB (970436) · Official")).toBe("970436");
    expect(extractBankBinFromDisplay("970407")).toBe("970407");
  });

  it("sets recommendedIndex = -1 on clean ALLOW cases and calls GEMINI_PRIMARY_MODEL with 7s timeout", async () => {
    expect(PROPOSER_GEMINI_TIMEOUT_MS).toBe(7_000);

    const cleanTier1 = evaluateTier1Scan({
      text: "Chuyen tien com trua van phong 120.000 VND",
    });
    const cleanCase: WorkspaceCaseWithIocs = {
      id: "44444444-4444-4444-8444-444444444444",
      maskedInputSummary: cleanTier1.maskedInputSummary,
      riskScore: 10,
      verdict: "ALLOW",
      fallbackMode: "none",
      evidenceBundle: cleanTier1.evidenceBundle,
      status: "open",
      createdAt: new Date(),
      iocs: [
        {
          entityType: "bank_account",
          entityKey: computeIocKey("bank_account", "970436:0011004567890"),
          entityDisplay: "VCB · ****7890",
        },
      ],
    };

    const seed = buildSeedDataset();
    const detResult = await proposeAndBacktestRules({
      scanCase: cleanCase,
      historicalTransactions: seed.transactions,
      existingActiveRules: [],
    });

    expect(detResult.sourceCaseVerdict).toBe("ALLOW");
    expect(detResult.isCleanSourceCase).toBe(true);
    expect(detResult.recommendedIndex).toBe(-1);
    expect(detResult.advisorySummaryVi).toContain("ALLOW");
    expect(detResult.advisorySummaryEn).toContain("ALLOW");

    process.env.GEMINI_API_KEY = "fake-primary-proposer-key";
    process.env.GEMINI_PRIMARY_MODEL = "gemini-3.5-flash-lite";
    process.env.GEMINI_FALLBACK_MODEL = "gemini-3.1-flash-lite";
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summaryVi: "Ca gốc là ALLOW, cần xác minh kỹ trước khi Approve.",
        summaryEn: "Source case is ALLOW; review manually before approving.",
        rationalesVi: ["Ca gốc ALLOW — không khuyến nghị tự động chặn."],
        rationalesEn: ["Source case is ALLOW — auto-blocking disabled."],
      }),
    });

    const aiResult = await proposeAndBacktestRules({
      scanCase: cleanCase,
      historicalTransactions: seed.transactions,
      existingActiveRules: [],
    });

    expect(aiResult.advisoryTier).toBe("gemini_flash_lite");
    expect(aiResult.advisoryModel).toBe("gemini-3.5-flash-lite");
    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-3.5-flash-lite" })
    );
  });
});

describe("Slice 4A — Workspace Passcode Gate, OPS_SESSION_SECRET & Origin CSRF", () => {
  it("enforces OPS_ACCESS_CODE, prefers OPS_SESSION_SECRET, and blocks cross-origin POST/DELETE (403)", async () => {
    expect(verifyOpsPasscode("ops-secret-42", "ops-secret-42")).toBe(true);
    expect(verifyOpsPasscode("ops-secret-43", "ops-secret-42")).toBe(false);
    expect(verifyOpsPasscode("", "ops-secret-42")).toBe(false);

    const envMap = process.env as Record<string, string | undefined>;
    const prevAccess = envMap.OPS_ACCESS_CODE;
    const prevSessSecret = envMap.OPS_SESSION_SECRET;
    const prevIocSecret = envMap.IOC_HMAC_SECRET;
    const prevNodeEnv = envMap.NODE_ENV;

    try {
      // OPS_SESSION_SECRET takes precedence over IOC_HMAC_SECRET
      envMap.OPS_SESSION_SECRET = "dedicated-session-secret-xyz";
      envMap.IOC_HMAC_SECRET = "different-ioc-secret-abc";
      const { token: opsToken } = createOpsSessionToken("Analyst Sec", {
        nowSec: 1_800_000_000,
      });
      expect(
        verifyOpsSessionToken(opsToken, {
          secret: "dedicated-session-secret-xyz",
          nowSec: 1_800_000_010,
        })?.sub
      ).toBe("Analyst Sec");
      expect(
        verifyOpsSessionToken(opsToken, {
          secret: "different-ioc-secret-abc",
          nowSec: 1_800_000_010,
        })
      ).toBeNull();

      // GET /api/workspace/session reports passcodeRequired when OPS_ACCESS_CODE set
      const samplePasscode = "test-ops-000";
      envMap.OPS_ACCESS_CODE = samplePasscode;
      const getWithPass = await sessionGet(
        new Request("http://localhost/api/workspace/session")
      );
      expect(await getWithPass.json()).toMatchObject({
        authenticated: false,
        passcodeRequired: true,
      });

      // Missing/wrong passcode -> 401 INVALID_PASSCODE
      const badPassRes = await sessionPost(
        new Request("http://localhost/api/workspace/session", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": "198.51.100.201",
          },
          body: JSON.stringify({ passcode: "wrong-code" }),
        })
      );
      expect(badPassRes.status).toBe(401);
      expect(await badPassRes.json()).toEqual({ error: "INVALID_PASSCODE" });

      // Valid passcode + trusted same-host Origin -> 200 + Set-Cookie
      const okPassRes = await sessionPost(
        new Request("https://tinpay.vercel.app/api/workspace/session", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            host: "tinpay.vercel.app",
            origin: "https://tinpay.vercel.app",
            "x-real-ip": "198.51.100.202",
          },
          body: JSON.stringify({
            analystName: "Lead Analyst",
            passcode: samplePasscode,
          }),
        })
      );
      expect(okPassRes.status).toBe(200);
      expect(okPassRes.headers.get("set-cookie")).toContain(
        `${OPS_SESSION_COOKIE_NAME}=`
      );

      // Fail-closed 503 when NODE_ENV=production and OPS_ACCESS_CODE unset
      delete envMap.OPS_ACCESS_CODE;
      envMap.NODE_ENV = "production";
      const prodUnconfRes = await sessionPost(
        new Request("https://tinpay.vercel.app/api/workspace/session", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": "198.51.100.203",
          },
          body: JSON.stringify({ analystName: "Prod User" }),
        })
      );
      expect(prodUnconfRes.status).toBe(503);
      expect(await prodUnconfRes.json()).toEqual({
        error: "OPS_ACCESS_CODE_UNCONFIGURED",
      });

      // Cross-origin CSRF rejection (403 INVALID_ORIGIN) across workspace mutations
      expect(
        isTrustedOrigin(
          new Request("https://tinpay.vercel.app/api/workspace/seed", {
            method: "POST",
            headers: {
              host: "tinpay.vercel.app",
              origin: "https://evil.example",
            },
          })
        )
      ).toBe(false);
      expect(
        isTrustedOrigin(
          new Request("https://tinpay.vercel.app/api/workspace/seed", {
            method: "POST",
            headers: {
              host: "tinpay.vercel.app",
              origin: "null",
            },
          })
        )
      ).toBe(false);

      const csrfHeaders = {
        host: "tinpay.vercel.app",
        origin: "https://evil.example",
      };
      const validUuid = "11111111-1111-4111-8111-111111111111";

      expect(
        (
          await sessionPost(
            new Request("https://tinpay.vercel.app/api/workspace/session", {
              method: "POST",
              headers: csrfHeaders,
            })
          )
        ).status
      ).toBe(403);
      expect(
        (
          await sessionDelete(
            new Request("https://tinpay.vercel.app/api/workspace/session", {
              method: "DELETE",
              headers: csrfHeaders,
            })
          )
        ).status
      ).toBe(403);
      expect(
        (
          await seedPost(
            new Request("https://tinpay.vercel.app/api/workspace/seed", {
              method: "POST",
              headers: csrfHeaders,
            })
          )
        ).status
      ).toBe(403);
      expect(
        (
          await backtestRulePost(
            new Request(
              "https://tinpay.vercel.app/api/workspace/rules/backtest",
              { method: "POST", headers: csrfHeaders }
            )
          )
        ).status
      ).toBe(403);
      expect(
        (
          await approveRulePost(
            new Request(
              "https://tinpay.vercel.app/api/workspace/rules/approve",
              { method: "POST", headers: csrfHeaders }
            )
          )
        ).status
      ).toBe(403);
      expect(
        (
          await archiveRulePost(
            new Request(
              `https://tinpay.vercel.app/api/workspace/rules/${validUuid}/archive`,
              { method: "POST", headers: csrfHeaders }
            ),
            { params: Promise.resolve({ id: validUuid }) }
          )
        ).status
      ).toBe(403);
      expect(
        (
          await resolveCasePost(
            new Request(
              `https://tinpay.vercel.app/api/workspace/cases/${validUuid}/resolve`,
              { method: "POST", headers: csrfHeaders }
            ),
            { params: Promise.resolve({ id: validUuid }) }
          )
        ).status
      ).toBe(403);
    } finally {
      if (prevAccess === undefined) delete envMap.OPS_ACCESS_CODE;
      else envMap.OPS_ACCESS_CODE = prevAccess;
      if (prevSessSecret === undefined) delete envMap.OPS_SESSION_SECRET;
      else envMap.OPS_SESSION_SECRET = prevSessSecret;
      if (prevIocSecret === undefined) delete envMap.IOC_HMAC_SECRET;
      else envMap.IOC_HMAC_SECRET = prevIocSecret;
      if (prevNodeEnv === undefined) delete envMap.NODE_ENV;
      else envMap.NODE_ENV = prevNodeEnv;
    }
  });
});

describe("Slice 4A.2 — Weighted Fraud Ring / BFS Campaign Clustering", () => {
  it("excludes coarse bank_bin/scam_pattern and ALLOW cases from Hubs & campaigns, and clusters High-Precision Hub rings via BFS", () => {
    const dummyTier1 = evaluateTier1Scan({ text: "test" });

    // 1. Two risky cases sharing ONLY coarse context (bank_bin + scam_pattern) -> 0 Hubs, 0 Campaigns
    const coarseOnlyCases: WorkspaceCaseWithIocs[] = [
      {
        id: "55555555-5555-4555-8555-000000000001",
        maskedInputSummary: "Ca 1 dung MBBank",
        riskScore: 65,
        verdict: "COOLING_OFF",
        fallbackMode: "deterministic_tier1",
        evidenceBundle: dummyTier1.evidenceBundle,
        status: "escalated",
        createdAt: new Date("2026-11-30T08:00:00Z"),
        iocs: [
          {
            entityType: "bank_bin",
            entityKey: computeIocKey("bank_bin", "970422"),
            entityDisplay: "MB (970422)",
          },
          {
            entityType: "scam_pattern",
            entityKey: computeIocKey("scam_pattern", "fake_shipper_fee"),
            entityDisplay: "fake_shipper_fee",
          },
        ],
      },
      {
        id: "55555555-5555-4555-8555-000000000002",
        maskedInputSummary: "Ca 2 cung MBBank khac chu",
        riskScore: 70,
        verdict: "COOLING_OFF",
        fallbackMode: "deterministic_tier1",
        evidenceBundle: dummyTier1.evidenceBundle,
        status: "open",
        createdAt: new Date("2026-11-30T08:05:00Z"),
        iocs: [
          {
            entityType: "bank_bin",
            entityKey: computeIocKey("bank_bin", "970422"),
            entityDisplay: "MB (970422)",
          },
          {
            entityType: "scam_pattern",
            entityKey: computeIocKey("scam_pattern", "fake_shipper_fee"),
            entityDisplay: "fake_shipper_fee",
          },
        ],
      },
    ];

    const coarseGraph = buildFraudEntityGraph(coarseOnlyCases);
    expect(coarseGraph.hubCount).toBe(0);
    expect(coarseGraph.campaigns).toEqual([]);
    for (const node of coarseGraph.nodes) {
      if (node.data.kind === "ioc") {
        expect(node.data.isHub).toBe(false);
        expect(node.data.isHighPrecision).toBe(false);
        expect(node.data.precisionWeight).toBe(0.25);
      }
    }

    // 2. Two ALLOW cases sharing a clean bank_account -> 0 Fraud Campaigns
    const sharedCleanAccKey = computeIocKey(
      "bank_account",
      "970436:0011004567890"
    );
    const cleanPairGraph = buildFraudEntityGraph([
      {
        ...coarseOnlyCases[0]!,
        id: "55555555-5555-4555-8555-000000000003",
        verdict: "ALLOW",
        riskScore: 5,
        iocs: [
          {
            entityType: "bank_account",
            entityKey: sharedCleanAccKey,
            entityDisplay: "VCB · ****7890",
          },
        ],
      },
      {
        ...coarseOnlyCases[1]!,
        id: "55555555-5555-4555-8555-000000000004",
        verdict: "ALLOW",
        riskScore: 10,
        iocs: [
          {
            entityType: "bank_account",
            entityKey: sharedCleanAccKey,
            entityDisplay: "VCB · ****7890",
          },
        ],
      },
    ]);
    expect(cleanPairGraph.campaigns).toEqual([]);

    // 3. Risky cases connected via bank_account & domain via BFS hop -> 1 Fraud Campaign Cluster with highest-degree pivotIoc
    const muleAccKey = computeIocKey("bank_account", "970422:889900776655");
    const phishDomain = "vneid-capnhat.top";
    const phishDomainKey = computeIocKey("domain", phishDomain);
    const campaignCases: WorkspaceCaseWithIocs[] = [
      {
        ...coarseOnlyCases[0]!,
        id: "66666666-6666-4666-8666-000000000001",
        riskScore: 90,
        verdict: "BLOCK",
        iocs: [
          {
            entityType: "bank_account",
            entityKey: muleAccKey,
            entityDisplay: "MB · ****6655",
          },
        ],
      },
      {
        ...coarseOnlyCases[1]!,
        id: "66666666-6666-4666-8666-000000000002",
        riskScore: 80,
        verdict: "BLOCK",
        iocs: [
          {
            entityType: "bank_account",
            entityKey: muleAccKey,
            entityDisplay: "MB · ****6655",
          },
          {
            entityType: "domain",
            entityKey: phishDomainKey,
            entityDisplay: phishDomain,
          },
        ],
      },
      {
        ...coarseOnlyCases[1]!,
        id: "66666666-6666-4666-8666-000000000003",
        riskScore: 70,
        verdict: "COOLING_OFF",
        iocs: [
          {
            entityType: "domain",
            entityKey: phishDomainKey,
            entityDisplay: phishDomain,
          },
          {
            entityType: "bank_account",
            entityKey: muleAccKey,
            entityDisplay: "MB · ****6655",
          },
        ],
      },
    ];

    const ringGraph = buildFraudEntityGraph(campaignCases);
    expect(ringGraph.hubCount).toBe(2);
    expect(ringGraph.campaigns).toHaveLength(1);
    expect(ringGraph.campaigns[0]).toMatchObject({
      id: "CAMPAIGN-1",
      caseCount: 3,
      avgRiskScore: 80,
      highPrecisionIocCount: 2,
      pivotIoc: {
        entityType: "bank_account",
        entityKey: muleAccKey,
        entityDisplay: "MB · ****6655",
        degree: 3,
      },
    });

    // 4. Resolving 2 of the 3 linked cases drops activeDegree to 1 -> isHub=false, hubCount=0, campaigns=[], while keeping historical nodes
    const partialResolvedGraph = buildFraudEntityGraph(
      campaignCases.map((c, idx) =>
        idx < 2 ? { ...c, status: "resolved" as const } : c
      )
    );
    expect(partialResolvedGraph.totalCaseNodes).toBe(3);
    expect(partialResolvedGraph.hubCount).toBe(0);
    expect(partialResolvedGraph.campaigns).toEqual([]);
    const formerHub = partialResolvedGraph.nodes.find(
      (n) => n.data.kind === "ioc" && n.data.entityKey === muleAccKey
    );
    expect(formerHub?.data.kind).toBe("ioc");
    if (formerHub?.data.kind === "ioc") {
      expect(formerHub.data.isHub).toBe(false);
      expect(formerHub.data.activeDegree).toBe(1);
      expect(formerHub.data.degree).toBe(3);
    }

    // 5. Resolving all linked cases yields activeDegree === 0, hubCount === 0, campaigns === []
    const allResolvedGraph = buildFraudEntityGraph(
      campaignCases.map((c) => ({ ...c, status: "resolved" as const }))
    );
    expect(allResolvedGraph.totalCaseNodes).toBe(3);
    expect(allResolvedGraph.hubCount).toBe(0);
    expect(allResolvedGraph.campaigns).toEqual([]);
    const resolvedHub = allResolvedGraph.nodes.find(
      (n) => n.data.kind === "ioc" && n.data.entityKey === muleAccKey
    );
    if (resolvedHub?.data.kind === "ioc") {
      expect(resolvedHub.data.isHub).toBe(false);
      expect(resolvedHub.data.activeDegree).toBe(0);
    }
  });
});

describe("Slice 4B.2 — Multi-Passcode & Ops Login Audit Trail", () => {
  it("resolves server-side label identity (anti-spoofing), fails closed on empty entries, records hashed-IP audit trail, and enforces Zero-SSRF Discord webhooks", async () => {
    const envMap = process.env as Record<string, string | undefined>;
    const prevAccess = envMap.OPS_ACCESS_CODE;
    const prevSessSecret = envMap.OPS_SESSION_SECRET;
    const prevWebhook = envMap.OPS_LOGIN_WEBHOOK_URL;
    const prevIocSecret = envMap.IOC_HMAC_SECRET;
    const prevNodeEnv = envMap.NODE_ENV;

    vi.spyOn(console, "info").mockImplementation(() => {});

    try {
      envMap.OPS_SESSION_SECRET = "slice4b2-session-secret";
      envMap.IOC_HMAC_SECRET = "slice4b2-ioc-secret";
      envMap.OPS_ACCESS_CODE = "TinPay Team:Team-94x!,MoMo Judge:MoMo-2026!";

      // 1. Multi-passcode parsing & constant-time match
      const entries = parseOpsPasscodeEntries(envMap.OPS_ACCESS_CODE);
      expect(entries).toEqual([
        { label: "TinPay Team", code: "Team-94x!" },
        { label: "MoMo Judge", code: "MoMo-2026!" },
      ]);
      expect(matchOpsPasscode("MoMo-2026!", envMap.OPS_ACCESS_CODE)).toEqual({
        matched: true,
        label: "MoMo Judge",
      });
      expect(verifyOpsPasscode("Team-94x!", envMap.OPS_ACCESS_CODE)).toBe(true);

      // 2. Login as MoMo Judge assigns session.sub === "MoMo Judge"
      const judgeLoginRes = await sessionPost(
        new Request("http://localhost/api/workspace/session", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": "203.0.113.10",
            "user-agent": "Vitest-Judge/1.0",
          },
          body: JSON.stringify({
            passcode: "MoMo-2026!",
            analystName: "Custom Name",
          }),
        })
      );
      expect(judgeLoginRes.status).toBe(200);
      const judgeBody = (await judgeLoginRes.json()) as {
        authenticated: boolean;
        session: { sub: string } | null;
      };
      expect(judgeBody.authenticated).toBe(true);
      expect(judgeBody.session?.sub).toBe("MoMo Judge");

      // 3. Anti-spoofing: Team code with spoofed analystName="MoMo Judge" still forces "TinPay Team"
      const teamLoginRes = await sessionPost(
        new Request("http://localhost/api/workspace/session", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": "203.0.113.11",
          },
          body: JSON.stringify({
            passcode: "Team-94x!",
            analystName: "MoMo Judge",
          }),
        })
      );
      expect(teamLoginRes.status).toBe(200);
      const teamBody = (await teamLoginRes.json()) as {
        session: { sub: string } | null;
      };
      expect(teamBody.session?.sub).toBe("TinPay Team");
      const teamCookie = extractCookieValue(
        teamLoginRes.headers.get("set-cookie")
      );

      // 4. Failed login records login_failed with actorLabel "unknown" & raw IP never stored
      const failedRes = await sessionPost(
        new Request("http://localhost/api/workspace/session", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": "203.0.113.99",
          },
          body: JSON.stringify({ passcode: "wrong-passcode" }),
        })
      );
      expect(failedRes.status).toBe(401);

      // 5. Logout on DELETE records logout event for authenticated actor
      const logoutRes = await sessionDelete(
        new Request("http://localhost/api/workspace/session", {
          method: "DELETE",
          headers: {
            cookie: teamCookie,
            "x-real-ip": "203.0.113.11",
          },
        })
      );
      expect(logoutRes.status).toBe(200);

      expect(inMemoryStore.auditLogs.map((l) => l.eventType)).toEqual([
        "login_success",
        "login_success",
        "login_failed",
        "logout",
      ]);
      expect(inMemoryStore.auditLogs[0]).toMatchObject({
        eventType: "login_success",
        actorLabel: "MoMo Judge",
        success: true,
        userAgent: "Vitest-Judge/1.0",
      });
      expect(inMemoryStore.auditLogs[0]?.ipHash).toMatch(/^[0-9a-f]{64}$/);
      expect(inMemoryStore.auditLogs[0]?.ipHash).toBe(
        hashAuditIp("203.0.113.10")
      );
      expect(JSON.stringify(inMemoryStore.auditLogs)).not.toContain(
        "203.0.113.10"
      );
      expect(JSON.stringify(inMemoryStore.auditLogs)).not.toContain(
        "203.0.113.99"
      );
      expect(inMemoryStore.auditLogs[2]).toMatchObject({
        eventType: "login_failed",
        actorLabel: "unknown",
        success: false,
      });
      expect(inMemoryStore.auditLogs[3]).toMatchObject({
        eventType: "logout",
        actorLabel: "TinPay Team",
        success: true,
      });

      // 6. Malformed/empty entries fail closed (never match empty passcode, 503 in prod)
      expect(parseOpsPasscodeEntries("MoMo Judge:, ,")).toEqual([]);
      expect(matchOpsPasscode("", "MoMo Judge:, ,")).toEqual({
        matched: false,
        label: null,
      });
      envMap.OPS_ACCESS_CODE = "MoMo Judge:, ,";
      envMap.NODE_ENV = "production";
      const malformedProdRes = await sessionPost(
        new Request("https://tinpay.vercel.app/api/workspace/session", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": "203.0.113.77",
          },
          body: JSON.stringify({ passcode: "anything" }),
        })
      );
      expect(malformedProdRes.status).toBe(503);
      expect(await malformedProdRes.json()).toEqual({
        error: "OPS_ACCESS_CODE_UNCONFIGURED",
      });

      // 7. Zero-SSRF Discord webhook allowlist
      expect(
        isAllowedOpsWebhookUrl("https://discord.com/api/webhooks/123/abc")
      ).toBe("https://discord.com/api/webhooks/123/abc");
      expect(
        isAllowedOpsWebhookUrl("https://discordapp.com/api/webhooks/123/abc")
      ).toBe("https://discordapp.com/api/webhooks/123/abc");
      expect(
        isAllowedOpsWebhookUrl("http://discord.com/api/webhooks/123/abc")
      ).toBeNull();
      expect(
        isAllowedOpsWebhookUrl("https://169.254.169.254/latest")
      ).toBeNull();
      expect(
        isAllowedOpsWebhookUrl("https://evil.com/api/webhooks/123")
      ).toBeNull();
    } finally {
      if (prevAccess === undefined) delete envMap.OPS_ACCESS_CODE;
      else envMap.OPS_ACCESS_CODE = prevAccess;
      if (prevSessSecret === undefined) delete envMap.OPS_SESSION_SECRET;
      else envMap.OPS_SESSION_SECRET = prevSessSecret;
      if (prevWebhook === undefined) delete envMap.OPS_LOGIN_WEBHOOK_URL;
      else envMap.OPS_LOGIN_WEBHOOK_URL = prevWebhook;
      if (prevIocSecret === undefined) delete envMap.IOC_HMAC_SECRET;
      else envMap.IOC_HMAC_SECRET = prevIocSecret;
      if (prevNodeEnv === undefined) delete envMap.NODE_ENV;
      else envMap.NODE_ENV = prevNodeEnv;
    }
  });
});

describe("Slice 5F — Batch Campaign Case Resolution Endpoint & Graph Sync", () => {
  it("enforces Origin CSRF (403), session auth (401), schema validation (400), resolves multi-case campaign cleanly, and clears graph campaigns on overview", async () => {
    const validUuid1 = "77777777-7777-4777-8777-000000000001";
    const validUuid2 = "77777777-7777-4777-8777-000000000002";

    // 403 Cross-Origin CSRF
    expect(
      (
        await resolveBatchPost(
          new Request("https://tinpay.vercel.app/api/workspace/cases/resolve-batch", {
            method: "POST",
            headers: {
              host: "tinpay.vercel.app",
              origin: "https://evil.example",
              "content-type": "application/json",
            },
            body: JSON.stringify({ caseIds: [validUuid1] }),
          })
        )
      ).status
    ).toBe(403);

    // 401 Unauthenticated
    expect(
      (
        await resolveBatchPost(
          new Request("http://localhost/api/workspace/cases/resolve-batch", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ caseIds: [validUuid1] }),
          })
        )
      ).status
    ).toBe(401);

    const signInRes = await sessionPost(
      new Request("http://localhost/api/workspace/session", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.250" },
      })
    );
    expect(signInRes.status).toBe(200);
    const cookie = extractCookieValue(signInRes.headers.get("set-cookie"));

    // 400 Invalid UUIDs / empty list
    expect(
      (
        await resolveBatchPost(
          new Request("http://localhost/api/workspace/cases/resolve-batch", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              cookie,
              "x-real-ip": "198.51.100.250",
            },
            body: JSON.stringify({ caseIds: ["not-a-uuid"] }),
          })
        )
      ).status
    ).toBe(400);

    const sharedDomain = "shipper-huythe-batch.top";
    const domainKey = computeIocKey("domain", sharedDomain);
    const dummyTier1 = evaluateTier1Scan({ text: "test" });

    inMemoryStore.cases.set(validUuid1, {
      id: validUuid1,
      maskedInputSummary: "Ca 1 dinh link gia shipper",
      riskScore: 86,
      verdict: "BLOCK",
      fallbackMode: "none",
      evidenceBundle: dummyTier1.evidenceBundle,
      status: "escalated",
      createdAt: new Date("2026-12-03T10:00:00Z"),
      iocs: [
        { entityType: "domain", entityKey: domainKey, entityDisplay: sharedDomain },
      ],
    });
    inMemoryStore.cases.set(validUuid2, {
      id: validUuid2,
      maskedInputSummary: "Ca 2 cung link gia shipper",
      riskScore: 82,
      verdict: "BLOCK",
      fallbackMode: "none",
      evidenceBundle: dummyTier1.evidenceBundle,
      status: "open",
      createdAt: new Date("2026-12-03T10:05:00Z"),
      iocs: [
        { entityType: "domain", entityKey: domainKey, entityDisplay: sharedDomain },
      ],
    });

    const beforeOverview = (await (
      await overviewGet(
        new Request("http://localhost/api/workspace/overview", {
          headers: { cookie, "x-real-ip": "198.51.100.250" },
        })
      )
    ).json()) as { graph: { hubCount: number; campaigns: unknown[] } };
    expect(beforeOverview.graph.hubCount).toBe(1);
    expect(beforeOverview.graph.campaigns).toHaveLength(1);

    // Resolve the campaign cluster atomically
    const resolveRes = await resolveBatchPost(
      new Request("http://localhost/api/workspace/cases/resolve-batch", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
          "x-real-ip": "198.51.100.250",
        },
        body: JSON.stringify({ caseIds: [validUuid1, validUuid2, validUuid1] }),
      })
    );
    expect(resolveRes.status).toBe(200);
    const resolveBody = (await resolveRes.json()) as {
      ok: boolean;
      resolvedCount: number;
      resolvedIds: string[];
    };
    expect(resolveBody).toEqual({
      ok: true,
      resolvedCount: 2,
      resolvedIds: [validUuid1, validUuid2],
    });

    const afterOverview = (await (
      await overviewGet(
        new Request("http://localhost/api/workspace/overview", {
          headers: { cookie, "x-real-ip": "198.51.100.250" },
        })
      )
    ).json()) as { graph: { hubCount: number; campaigns: unknown[] } };
    expect(afterOverview.graph.hubCount).toBe(0);
    expect(afterOverview.graph.campaigns).toEqual([]);
  });
});
