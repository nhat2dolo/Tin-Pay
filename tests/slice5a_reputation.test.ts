import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import type { AnalyzeApiResponse } from "@/components/shield/types";
import { VerdictPanel } from "@/components/shield/verdict-panel";
import { DEMO_SCENARIOS } from "@/lib/client/demo-scenarios";
import { SIGNAL_TACTIC_LABELS } from "@/lib/core/gemini-analyzer";
import { computeIocKey } from "@/lib/core/prompt-guard";
import { resetRateLimitStore } from "@/lib/core/rate-limit";
import {
  applyIocReputation,
  computeIocReputationWeight,
  evaluateTier1Scan,
  isEligibleReputationIoc,
  type ExtractedIoc,
  type IocSighting,
} from "@/lib/core/rule-engine";
import { buildVietQrPayload, parseVietQr } from "@/lib/core/vietqr";
import type { AppDb } from "@/lib/db/client";
import {
  getActiveFraudRules,
  getIocSightings,
  persistScanCaseWithIocs,
} from "@/lib/db/queries";
import type { VerdictLevel } from "@/lib/db/schema";
import { DICTIONARIES } from "@/lib/i18n";

const { mockGenerateContent } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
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

vi.mock("@/lib/db/queries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/queries")>();
  return {
    ...actual,
    getActiveFraudRules: vi.fn(),
    getIocSightings: vi.fn(),
    persistScanCaseWithIocs: vi.fn(),
  };
});

const ORIGINAL_GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;

function restoreEnv(key: string, value: string | undefined): void {
  const envMap = process.env as Record<string, string | undefined>;
  if (value === undefined) {
    delete envMap[key];
  } else {
    envMap[key] = value;
  }
}

beforeEach(() => {
  resetRateLimitStore();
  mockGenerateContent.mockReset();
  vi.mocked(getActiveFraudRules).mockReset().mockResolvedValue([]);
  vi.mocked(getIocSightings).mockReset().mockResolvedValue([]);
  vi.mocked(persistScanCaseWithIocs)
    .mockReset()
    .mockResolvedValue({
      caseId: "55555555-5555-4555-8555-000000000001",
      status: "open",
      createdAt: new Date("2026-12-02T10:00:00Z"),
    });
  delete (process.env as Record<string, string | undefined>).GEMINI_API_KEY;
});

afterEach(() => {
  restoreEnv("GEMINI_API_KEY", ORIGINAL_GEMINI_API_KEY);
  restoreEnv("DATABASE_URL", ORIGINAL_DATABASE_URL);
  vi.restoreAllMocks();
});

describe("Slice 5A — applyIocReputation Pure Weight Schedule, Ceiling & Floors", () => {
  const cleanTier1 = () =>
    evaluateTier1Scan({
      text: "Chuyển tiền mua lại bàn làm việc văn phòng cũ nhé",
      activeRules: [],
      locale: "vi",
    });

  it("returns exact tier1 reference unchanged when sightings is empty", () => {
    const base = cleanTier1();
    expect(base.verdict).toBe("ALLOW");
    expect(base.riskScore).toBe(0);

    const out = applyIocReputation(base, []);
    expect(out).toBe(base);
  });

  it("applies exact n = 1, 2, 3, 4+ weights for bank_account, phone, and domain via Noisy-OR without mutating tier1", () => {
    const base = cleanTier1();
    const lastSeenAt = new Date("2026-12-02T09:00:00Z");

    // bank_account & phone: min(65, 30 + 15 * (n - 1)) -> 30, 45, 60, 65
    const expectedAccountScores: Array<[number, number, VerdictLevel]> = [
      [1, 30, "WARN"],
      [2, 45, "WARN"],
      [3, 60, "COOLING_OFF"],
      [4, 65, "COOLING_OFF"],
      [8, 65, "COOLING_OFF"],
    ];

    for (const [count, expectedWeight, expectedVerdict] of expectedAccountScores) {
      expect(computeIocReputationWeight("bank_account", count)).toBe(
        expectedWeight
      );
      expect(computeIocReputationWeight("phone", count)).toBe(expectedWeight);

      const acctOut = applyIocReputation(base, [
        {
          entityType: "bank_account",
          entityKey: computeIocKey("bank_account", "970422:889900776655"),
          entityDisplay: "MB · ****6655",
          sightingCount: count,
          lastSeenAt,
        },
      ]);
      expect(acctOut.riskScore).toBe(expectedWeight);
      expect(acctOut.verdict).toBe(expectedVerdict);
      expect(acctOut.evidenceBundle.heuristicSignals).toContainEqual(
        expect.objectContaining({
          code: "IOC_SIGHTED_IN_RISKY_CASES",
          category: "ioc_reputation",
          weight: expectedWeight,
        })
      );

      const phoneOut = applyIocReputation(base, [
        {
          entityType: "phone",
          entityKey: computeIocKey("phone", "0988777666"),
          entityDisplay: "098****666",
          sightingCount: count,
          lastSeenAt,
        },
      ]);
      expect(phoneOut.riskScore).toBe(expectedWeight);
      expect(phoneOut.verdict).toBe(expectedVerdict);
    }

    // domain: min(55, 25 + 10 * (n - 1)) -> 25, 35, 45, 55
    const expectedDomainScores: Array<[number, number, VerdictLevel]> = [
      [1, 25, "WARN"],
      [2, 35, "WARN"],
      [3, 45, "WARN"],
      [4, 55, "COOLING_OFF"],
      [10, 55, "COOLING_OFF"],
    ];

    for (const [count, expectedWeight, expectedVerdict] of expectedDomainScores) {
      expect(computeIocReputationWeight("domain", count)).toBe(expectedWeight);

      const domainOut = applyIocReputation(base, [
        {
          entityType: "domain",
          entityKey: computeIocKey("domain", "shop-thanhly-gia-re.xyz"),
          entityDisplay: "shop-thanhly-gia-re.xyz",
          sightingCount: count,
          lastSeenAt,
        },
      ]);
      expect(domainOut.riskScore).toBe(expectedWeight);
      expect(domainOut.verdict).toBe(expectedVerdict);
    }

    // Immutability check on input tier1
    expect(base.riskScore).toBe(0);
    expect(base.verdict).toBe("ALLOW");
    expect(base.evidenceBundle.heuristicSignals).toHaveLength(0);
  });

  it("enforces hard ceiling 79 (never creates BLOCK from reputation alone) and monotonic floor (never lowers tier1)", () => {
    const base = cleanTier1();
    const lastSeenAt = new Date("2026-12-02T09:30:00Z");

    // Combined Noisy-OR of [65, 65, 55] is 94, but hard ceiling caps at 79 COOLING_OFF
    const maxedOut = applyIocReputation(base, [
      {
        entityType: "bank_account",
        entityKey: computeIocKey("bank_account", "970422:889900776655"),
        entityDisplay: "MB · ****6655",
        sightingCount: 6,
        lastSeenAt,
      },
      {
        entityType: "phone",
        entityKey: computeIocKey("phone", "0988777666"),
        entityDisplay: "098****666",
        sightingCount: 5,
        lastSeenAt,
      },
      {
        entityType: "domain",
        entityKey: computeIocKey("domain", "evil-campaign.top"),
        entityDisplay: "evil-campaign.top",
        sightingCount: 5,
        lastSeenAt,
      },
    ]);
    expect(maxedOut.riskScore).toBe(79);
    expect(maxedOut.verdict).toBe("COOLING_OFF");
    expect(maxedOut.verdict).not.toBe("BLOCK");

    // Existing Tier 1 BLOCK (e.g. .apk malware link, score >= 85) is NEVER lowered to 79
    const tier1Block = evaluateTier1Scan({
      text: "Tải ứng dụng tại https://vneid-capnhat.top/vneid.apk để định danh công an ngay lập tức",
      activeRules: [],
      locale: "vi",
    });
    expect(tier1Block.verdict).toBe("BLOCK");
    expect(tier1Block.riskScore).toBeGreaterThanOrEqual(85);

    const afterRepOnBlock = applyIocReputation(tier1Block, [
      {
        entityType: "domain",
        entityKey: computeIocKey("domain", "vneid-capnhat.top"),
        entityDisplay: "vneid-capnhat.top",
        sightingCount: 1,
        lastSeenAt,
      },
    ]);
    expect(afterRepOnBlock.riskScore).toBe(tier1Block.riskScore);
    expect(afterRepOnBlock.verdict).toBe("BLOCK");

    // Existing Tier 1 WARN (40) fused with n=1 bank_account (30) rises to 58 COOLING_OFF, never drops
    const tier1Warn = evaluateTier1Scan({
      text: "Tuyển cộng tác viên làm nhiệm vụ chốt đơn hoa hồng cao",
      activeRules: [],
      locale: "vi",
    });
    expect(tier1Warn.riskScore).toBe(40);
    expect(tier1Warn.verdict).toBe("WARN");

    const fusedWarn = applyIocReputation(tier1Warn, [
      {
        entityType: "bank_account",
        entityKey: computeIocKey("bank_account", "970423:023999888777"),
        entityDisplay: "TPB · ****8777",
        sightingCount: 1,
        lastSeenAt,
      },
    ]);
    expect(fusedWarn.riskScore).toBe(58);
    expect(fusedWarn.verdict).toBe("COOLING_OFF");
  });

  it("ignores official VN domains, known-benign VN domains, and non-high-precision IOCs", () => {
    const base = cleanTier1();
    const lastSeenAt = new Date("2026-12-02T09:30:00Z");

    const ignoredSightings: IocSighting[] = [
      {
        entityType: "domain",
        entityKey: computeIocKey("domain", "momo.vn"),
        entityDisplay: "momo.vn",
        sightingCount: 10,
        lastSeenAt,
      },
      {
        entityType: "domain",
        entityKey: computeIocKey("domain", "sub.vietcombank.com.vn"),
        entityDisplay: "sub.vietcombank.com.vn",
        sightingCount: 10,
        lastSeenAt,
      },
      {
        entityType: "domain",
        entityKey: computeIocKey("domain", "vneid.gov.vn"),
        entityDisplay: "vneid.gov.vn",
        sightingCount: 10,
        lastSeenAt,
      },
      {
        entityType: "domain",
        entityKey: computeIocKey("domain", "vnexpress.net"),
        entityDisplay: "vnexpress.net",
        sightingCount: 10,
        lastSeenAt,
      },
      {
        entityType: "domain",
        entityKey: computeIocKey("domain", "baochinhphu.vn"),
        entityDisplay: "baochinhphu.vn",
        sightingCount: 10,
        lastSeenAt,
      },
    ];

    for (const s of ignoredSightings) {
      expect(isEligibleReputationIoc(s)).toBe(false);
    }

    expect(
      isEligibleReputationIoc({
        entityType: "bank_bin",
        entityKey: computeIocKey("bank_bin", "970422"),
        entityDisplay: "MB (970422)",
      })
    ).toBe(false);
    expect(
      isEligibleReputationIoc({
        entityType: "scam_pattern",
        entityKey: computeIocKey("scam_pattern", "fake_shipper_fee"),
        entityDisplay: "fake_shipper_fee",
      })
    ).toBe(false);

    const out = applyIocReputation(base, ignoredSightings);
    expect(out).toBe(base);
    expect(out.verdict).toBe("ALLOW");
    expect(out.riskScore).toBe(0);
  });
});

describe("Slice 5A — getIocSightings Single Drizzle Query & Guards", () => {
  it("short-circuits to [] without touching DB on empty IOCs, unset DATABASE_URL, or excluded domains/types", async () => {
    const realQueries = await vi.importActual<
      typeof import("@/lib/db/queries")
    >("@/lib/db/queries");

    delete (process.env as Record<string, string | undefined>).DATABASE_URL;

    const sampleIocs: ExtractedIoc[] = [
      {
        entityType: "bank_account",
        entityKey: computeIocKey("bank_account", "970422:889900776655"),
        entityDisplay: "MB · ****6655",
      },
    ];

    // No db passed and DATABASE_URL unset -> []
    await expect(realQueries.getIocSightings(sampleIocs)).resolves.toEqual([]);

    const spyDb = {
      select: vi.fn(),
    } as unknown as AppDb;

    // Empty IOC list -> [] and 0 DB calls
    await expect(
      realQueries.getIocSightings([], { windowDays: 30 }, spyDb)
    ).resolves.toEqual([]);
    expect(spyDb.select).not.toHaveBeenCalled();

    // Only coarse IOCs + official/benign domains -> [] and 0 DB calls
    await expect(
      realQueries.getIocSightings(
        [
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
          {
            entityType: "domain",
            entityKey: computeIocKey("domain", "momo.vn"),
            entityDisplay: "momo.vn",
          },
          {
            entityType: "domain",
            entityKey: computeIocKey("domain", "vnexpress.net"),
            entityDisplay: "vnexpress.net",
          },
        ],
        { windowDays: 30 },
        spyDb
      )
    ).resolves.toEqual([]);
    expect(spyDb.select).not.toHaveBeenCalled();
  });

  it("executes exactly 1 join+groupBy Drizzle query without .transaction() and normalizes Neon string timestamps", async () => {
    const realQueries = await vi.importActual<
      typeof import("@/lib/db/queries")
    >("@/lib/db/queries");

    const acctKey = computeIocKey("bank_account", "970422:889900776655");
    const orderBy = vi.fn().mockResolvedValueOnce([
      {
        entityType: "bank_account",
        entityKey: acctKey,
        entityDisplay: "MB · ****6655",
        sightingCount: "2",
        lastSeenAt: "2026-12-01T15:30:00.000Z",
      },
    ]);
    const groupBy = vi.fn(() => ({ orderBy }));
    const where = vi.fn(() => ({ groupBy }));
    const innerJoin = vi.fn(() => ({ where }));
    const from = vi.fn(() => ({ innerJoin }));
    const select = vi.fn(() => ({ from }));

    const fakeDb = { select } as unknown as AppDb;

    const sightings = await realQueries.getIocSightings(
      [
        {
          entityType: "bank_account",
          entityKey: acctKey,
          entityDisplay: "MB · ****6655",
        },
        {
          entityType: "domain",
          entityKey: computeIocKey("domain", "vietcombank.com.vn"),
          entityDisplay: "vietcombank.com.vn",
        },
      ],
      { windowDays: 30, now: new Date("2026-12-02T12:00:00.000Z") },
      fakeDb
    );

    expect(select).toHaveBeenCalledTimes(1);
    expect(innerJoin).toHaveBeenCalledTimes(1);
    expect(where).toHaveBeenCalledTimes(1);
    expect(groupBy).toHaveBeenCalledTimes(1);
    expect(sightings).toHaveLength(1);
    expect(sightings[0]).toEqual({
      entityType: "bank_account",
      entityKey: acctKey,
      entityDisplay: "MB · ****6655",
      sightingCount: 2,
      lastSeenAt: new Date("2026-12-01T15:30:00.000Z"),
    });
    expect(sightings[0]?.lastSeenAt).toBeInstanceOf(Date);
  });
});

describe("Slice 5A — POST /api/analyze 2-Scan Reputation Elevation & Fail-Open", () => {
  it("elevates Scan #2 on the same mule STK even when scammer swaps narrative to benign text, without self-counting Scan #1", async () => {
    // Stateful mock backing store simulating scan_cases + case_iocs
    const storedRiskyCases: Array<{
      verdict: VerdictLevel;
      createdAt: Date;
      iocs: ExtractedIoc[];
    }> = [];

    vi.mocked(getIocSightings).mockImplementation(async (iocs) => {
      const counts = new Map<
        string,
        {
          entityType: "bank_account" | "phone" | "domain";
          entityKey: string;
          entityDisplay: string;
          sightingCount: number;
          lastSeenAt: Date;
        }
      >();
      for (const c of storedRiskyCases) {
        if (c.verdict !== "COOLING_OFF" && c.verdict !== "BLOCK") continue;
        for (const candidate of iocs) {
          if (!isEligibleReputationIoc(candidate)) continue;
          const matched = c.iocs.find(
            (i) =>
              i.entityType === candidate.entityType &&
              i.entityKey === candidate.entityKey
          );
          if (!matched) continue;
          const mapKey = `${matched.entityType}:${matched.entityKey}`;
          const prev = counts.get(mapKey);
          counts.set(mapKey, {
            entityType: candidate.entityType,
            entityKey: matched.entityKey,
            entityDisplay: matched.entityDisplay,
            sightingCount: (prev?.sightingCount ?? 0) + 1,
            lastSeenAt: c.createdAt,
          });
        }
      }
      return Array.from(counts.values());
    });

    vi.mocked(persistScanCaseWithIocs).mockImplementation(async (params) => {
      const createdAt = new Date("2026-12-02T10:05:00Z");
      storedRiskyCases.push({
        verdict: params.verdict,
        createdAt,
        iocs: params.iocs,
      });
      return {
        caseId: `55555555-5555-4555-8555-${String(storedRiskyCases.length).padStart(12, "0")}`,
        status: "open",
        createdAt,
      };
    });

    const demo2 = DEMO_SCENARIOS.find((d) => d.id === "scam-shipper-zeroday")!;
    // Same mule account (MB 970422 : 889900776655) but clean VietQR purpose & matching amount
    const cleanSameMuleQr = buildVietQrPayload({
      bin: "970422",
      accountNumber: "889900776655",
      amountVnd: 350_000,
      purpose: "Thanh toan ban ghe cu",
    });
    expect(parseVietQr(cleanSameMuleQr).isValid).toBe(true);

    // Baseline check: before Scan #1, cleanSameMuleQr + benign chat is ALLOW (0)
    const baselineTier1 = evaluateTier1Scan({
      rawQrPayload: cleanSameMuleQr,
      text: "Mình chuyển 350k tiền mua lại ghế văn phòng nhé",
      amountVnd: 350_000,
    });
    expect(baselineTier1.verdict).toBe("ALLOW");
    expect(baselineTier1.riskScore).toBe(0);

    // Scan #1: Victim reports/scans Demo #2 shipper scam -> COOLING_OFF, iocSightings = [] (no self-count)
    const scan1Res = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.81",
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
    const scan1Body = (await scan1Res.json()) as AnalyzeApiResponse;
    expect(scan1Body.verdict).toBe("COOLING_OFF");
    expect(scan1Body.iocSightings).toEqual([]);
    expect(Number.isInteger(scan1Body.latencyBreakdown?.reputationMs)).toBe(true);
    expect(scan1Body.latencyBreakdown?.reputationMs).toBeGreaterThanOrEqual(0);

    // Scan #2: Scammer reuses same STK (970422:889900776655) with completely benign second-hand sale text!
    // Even if Gemini is live and tries to return ALLOW (5), Monotonic Safety Floor preserves reputation WARN.
    process.env.GEMINI_API_KEY = "fake-gemini-key-for-reputation-test";
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        riskScore: 5,
        verdict: "ALLOW",
        explanationVi: "Tin nhắn mua ghế cũ nhưng tài khoản nhận có cảnh báo lịch sử.",
        explanationEn: "Benign chair purchase text but recipient account has prior alerts.",
        manipulationTacticsVi: [],
        manipulationTacticsEn: [],
        extractedRecipientName: null,
        extractedChatSummaryVi: null,
        extractedChatSummaryEn: null,
        scamCategory: "none",
        reverseQuestionsVi: ["Câu 1?", "Câu 2?", "Câu 3?"],
        reverseQuestionsEn: ["Q1?", "Q2?", "Q3?"],
      }),
    });

    const scan2Res = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.81",
        },
        body: JSON.stringify({
          rawQrPayload: cleanSameMuleQr,
          text: "Mình chuyển 350k tiền mua lại ghế văn phòng nhé",
          amountVnd: 350_000,
          locale: "vi",
        }),
      })
    );
    expect(scan2Res.status).toBe(200);
    const scan2Raw = await scan2Res.text();
    expect(scan2Raw).not.toContain("889900776655");

    const scan2Body = JSON.parse(scan2Raw) as AnalyzeApiResponse;
    expect(scan2Body.verdict).toBe("WARN");
    expect(scan2Body.riskScore).toBe(30);
    expect(scan2Body.iocSightings).toEqual([
      {
        entityType: "bank_account",
        entityDisplay: "MB · ****6655",
        sightingCount: 1,
        lastSeenAt: "2026-12-02T10:05:00.000Z",
      },
    ]);
    expect(
      scan2Body.evidenceBundle.heuristicSignals.some(
        (s) =>
          s.code === "IOC_SIGHTED_IN_RISKY_CASES" &&
          s.category === "ioc_reputation"
      )
    ).toBe(true);
    expect(scan2Body.manipulationTacticsVi).toContain(
      SIGNAL_TACTIC_LABELS.IOC_SIGHTED_IN_RISKY_CASES?.vi
    );
  });

  it("fails open with HTTP 200 when getIocSightings throws and caps public iocSightings at 5 masked items", async () => {
    vi.mocked(getIocSightings).mockRejectedValueOnce(
      new Error("Neon HTTP connection reset")
    );

    const failOpenRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.82",
        },
        body: JSON.stringify({
          text: "Gửi bạn 120.000 tiền cơm trưa văn phòng nhé",
          locale: "vi",
        }),
      })
    );
    expect(failOpenRes.status).toBe(200);
    const failOpenBody = (await failOpenRes.json()) as AnalyzeApiResponse;
    expect(failOpenBody.verdict).toBe("ALLOW");
    expect(failOpenBody.iocSightings).toEqual([]);
    expect(
      Number.isInteger(failOpenBody.latencyBreakdown?.reputationMs)
    ).toBe(true);

    // 7 sightings returned -> response JSON caps at 5 masked entries without exposing entityKey or raw PII
    const sevenSightings: IocSighting[] = Array.from({ length: 7 }, (_, idx) => ({
      entityType: "phone",
      entityKey: computeIocKey("phone", `091234567${idx}`),
      entityDisplay: `091234567${idx}`, // unmasked input to verify route masks it
      sightingCount: 4,
      lastSeenAt: new Date("2026-12-02T11:00:00.000Z"),
    }));
    vi.mocked(getIocSightings).mockResolvedValueOnce(sevenSightings);

    const cappedRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.83",
        },
        body: JSON.stringify({
          text: "Thanh toán đơn hàng",
          locale: "en",
        }),
      })
    );
    expect(cappedRes.status).toBe(200);
    const cappedRaw = await cappedRes.text();
    expect(cappedRaw).not.toContain("0912345670");

    const cappedBody = JSON.parse(cappedRaw) as AnalyzeApiResponse;
    expect(cappedBody.iocSightings).toHaveLength(5);
    expect(cappedBody.iocSightings?.[0]).toEqual({
      entityType: "phone",
      entityDisplay: "091****670",
      sightingCount: 4,
      lastSeenAt: "2026-12-02T11:00:00.000Z",
    });
    expect("entityKey" in (cappedBody.iocSightings?.[0] ?? {})).toBe(false);
    expect(cappedBody.riskScore).toBe(79);
    expect(cappedBody.verdict).toBe("COOLING_OFF");
  });
});

describe("Slice 5A — VerdictPanel Reputation Banner & Bilingual i18n", () => {
  it("renders prominent bilingual IOC sighting alert in VerdictPanel when iocSightings is non-empty", () => {
    expect(SIGNAL_TACTIC_LABELS.IOC_SIGHTED_IN_RISKY_CASES?.vi).toBeTruthy();
    expect(SIGNAL_TACTIC_LABELS.IOC_SIGHTED_IN_RISKY_CASES?.en).toBeTruthy();

    const formattedVi = DICTIONARIES.vi.shield.iocReputationItem
      .replace("{entity}", "MB · ****6655")
      .replace("{count}", "2");
    expect(formattedVi).toBe(
      "Thực thể MB · ****6655 đã xuất hiện trong 2 ca cảnh báo khác trong 30 ngày qua"
    );

    const formattedEn = DICTIONARIES.en.shield.iocReputationItem
      .replace("{entity}", "MB · ****6655")
      .replace("{count}", "2");
    expect(formattedEn).toContain("MB · ****6655");
    expect(formattedEn).toContain("2");
    expect(formattedEn).toContain("30 days");

    const baseTier1 = evaluateTier1Scan({ text: "Kiểm tra giao dịch" });
    const sampleResponse: AnalyzeApiResponse = {
      caseId: "55555555-5555-4555-8555-000000000099",
      persisted: true,
      caseStatus: "open",
      verdict: "WARN",
      riskScore: 45,
      fallbackMode: "deterministic_tier1",
      fallbackReason: "missing_api_key",
      tierUsed: "tier1_fallback",
      modelUsed: null,
      latencyMs: 12,
      latencyBreakdown: {
        dbReadMs: 2,
        tier1Ms: 1,
        reputationMs: 3,
        aiMs: 0,
        dbWriteMs: 4,
      },
      iocSightings: [
        {
          entityType: "bank_account",
          entityDisplay: "MB · ****6655",
          sightingCount: 2,
          lastSeenAt: "2026-12-02T10:05:00.000Z",
        },
      ],
      maskedInputSummary: "Kiểm tra giao dịch",
      explanation: "Cảnh báo lịch sử thực thể.",
      explanationVi: "Cảnh báo lịch sử thực thể.",
      explanationEn: "Entity reputation warning.",
      manipulationTactics: [
        SIGNAL_TACTIC_LABELS.IOC_SIGHTED_IN_RISKY_CASES!.vi,
      ],
      manipulationTacticsVi: [
        SIGNAL_TACTIC_LABELS.IOC_SIGHTED_IN_RISKY_CASES!.vi,
      ],
      manipulationTacticsEn: [
        SIGNAL_TACTIC_LABELS.IOC_SIGHTED_IN_RISKY_CASES!.en,
      ],
      extractedRecipientName: null,
      extractedChatSummaryVi: null,
      extractedChatSummaryEn: null,
      reverseQuestions: baseTier1.reverseQuestions,
      matchedRuleIds: [],
      iocs: baseTier1.iocs,
      evidenceBundle: {
        ...baseTier1.evidenceBundle,
        aiSummary: {
          explanationVi: "Cảnh báo lịch sử thực thể.",
          explanationEn: "Entity reputation warning.",
          manipulationTactics: [],
          manipulationTacticsVi: [],
          manipulationTacticsEn: [],
          extractedRecipientName: null,
          extractedChatSummaryVi: null,
          extractedChatSummaryEn: null,
          tierUsed: "tier1_fallback",
          modelUsed: null,
          fallbackReason: "missing_api_key",
        },
      },
    };

    const htmlWithSightings = renderToStaticMarkup(
      createElement(VerdictPanel, {
        result: sampleResponse,
        checkedQuestions: [false, false, false],
        onToggleQuestion: () => {},
      })
    );
    expect(htmlWithSightings).toContain('role="alert"');
    expect(htmlWithSightings).toContain(
      "Thực thể MB · ****6655 đã xuất hiện trong 2 ca cảnh báo khác trong 30 ngày qua"
    );

    const htmlWithoutSightings = renderToStaticMarkup(
      createElement(VerdictPanel, {
        result: { ...sampleResponse, iocSightings: [] },
        checkedQuestions: [false, false, false],
        onToggleQuestion: () => {},
      })
    );
    expect(htmlWithoutSightings).not.toContain(
      DICTIONARIES.vi.shield.iocReputationHeading
    );
  });
});
