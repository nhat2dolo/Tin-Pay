import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { evaluateTier1Scan } from "@/lib/core/rule-engine";
import {
  computeEvalSummary,
  evaluateEvalCase,
  loadEvalFixture,
} from "../scripts/eval-golden";

vi.mock("@/app/globals.css", () => ({}));
vi.mock("@/components/app-header", () => ({
  AppHeader: () => null,
}));

describe("Slice 4B — 74-Case Eval Harness & Branding Metadata", () => {
  it("loads clean golden (40) and holdout (34) fixtures without duplicate IDs or social links", () => {
    const golden = loadEvalFixture("golden");
    const holdout = loadEvalFixture("holdout");
    const combined = [...golden, ...holdout];

    expect(golden).toHaveLength(40);
    expect(golden.filter((r) => r.isScam)).toHaveLength(25);
    expect(golden.filter((r) => !r.isScam)).toHaveLength(15);

    expect(holdout).toHaveLength(34);
    expect(holdout.filter((r) => r.isScam)).toHaveLength(20);
    expect(holdout.filter((r) => !r.isScam)).toHaveLength(14);

    expect(combined).toHaveLength(74);
    expect(new Set(combined.map((r) => r.id)).size).toBe(74);

    for (const row of combined) {
      expect(row.chatText.toLowerCase()).not.toContain("facebook.com");
      expect(row.url.toLowerCase()).not.toContain("facebook.com");
      expect(row.sourceAndNote.toLowerCase()).not.toContain("facebook.com");
      if (row.url) {
        expect(row.url.startsWith("https://")).toBe(true);
      }
    }
  });

  it("maintains 0% False Positive Rate and >= 90% Tier 1 Recall across all 74 cases", async () => {
    const golden = loadEvalFixture("golden");
    const holdout = loadEvalFixture("holdout");
    const combined = [...golden, ...holdout];

    const outcomes = await Promise.all(
      combined.map((row) => evaluateEvalCase(row, "tier1"))
    );
    const summary = computeEvalSummary(outcomes);

    expect(summary.total).toBe(74);
    expect(summary.TN).toBe(29);
    expect(summary.FP).toBe(0);
    expect(summary.fpr).toBe(0);
    expect(summary.recall).toBeGreaterThanOrEqual(0.9);

    const eval09 = outcomes.find((item) => item.row.id === "EVAL-09");
    expect(eval09).toBeDefined();
    expect(eval09?.actualVerdict).not.toBe("ALLOW");
    expect(
      eval09?.tier1.evidenceBundle.heuristicSignals.some(
        (s) => s.code === "FAKE_SHIPPER_FEE"
      )
    ).toBe(true);

    const eval23 = outcomes.find((item) => item.row.id === "EVAL-23");
    expect(eval23).toBeDefined();
    expect(eval23?.actualVerdict).toBe("BLOCK");
    expect(
      eval23?.tier1.evidenceBundle.heuristicSignals.some(
        (s) => s.code === "AMOUNT_MISMATCH_QR_VS_CHECKOUT"
      )
    ).toBe(true);

    const hold07 = outcomes.find((item) => item.row.id === "HOLD-07");
    expect(hold07).toBeDefined();
    expect(hold07?.actualVerdict).not.toBe("ALLOW");

    const cleanWarrantyOrder = evaluateTier1Scan({
      text: "Đơn hàng điện thoại kèm thẻ bảo hành 12 tháng, giao hàng COD 5.000.000đ",
      amountVnd: 5_000_000,
      activeRules: [],
      locale: "vi",
    });
    expect(cleanWarrantyOrder.verdict).toBe("ALLOW");
    expect(cleanWarrantyOrder.riskScore).toBe(0);
  });

  it("provides valid branding icons, OpenGraph metadata, and Singapore Vercel config", async () => {
    const layoutMod = await import("@/app/layout");
    expect(layoutMod.metadata.metadataBase).toBeInstanceOf(URL);
    expect(layoutMod.metadata.applicationName).toBe("Tin Pay");
    expect(layoutMod.metadata.title).toBeTruthy();
    expect(layoutMod.metadata.description).toBeTruthy();
    expect(layoutMod.metadata.openGraph).toMatchObject({
      url: "/",
    });
    expect(layoutMod.metadata.twitter).toMatchObject({
      card: "summary_large_image",
    });

    const iconPath = path.resolve(process.cwd(), "src", "app", "icon.png");
    expect(fs.existsSync(iconPath)).toBe(true);
    const iconPng = fs.readFileSync(iconPath);
    expect(Array.from(iconPng.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(
      fs.existsSync(path.resolve(process.cwd(), "public", "brand", "tinpay-mark.png"))
    ).toBe(true);

    const appleIconMod = await import("@/app/apple-icon");
    expect(appleIconMod.size).toEqual({ width: 180, height: 180 });
    expect(appleIconMod.contentType).toBe("image/png");
    expect(typeof appleIconMod.default).toBe("function");

    const ogMod = await import("@/app/opengraph-image");
    expect(typeof ogMod.alt).toBe("string");
    expect(ogMod.alt.length).toBeGreaterThan(0);
    expect(ogMod.size).toEqual({ width: 1200, height: 630 });
    expect(ogMod.contentType).toBe("image/png");
    expect(typeof ogMod.default).toBe("function");

    const twitterMod = await import("@/app/twitter-image");
    expect(typeof twitterMod.alt).toBe("string");
    expect(twitterMod.size).toEqual({ width: 1200, height: 630 });
    expect(twitterMod.contentType).toBe("image/png");
    expect(typeof twitterMod.default).toBe("function");

    const vercelPath = path.resolve(process.cwd(), "vercel.json");
    const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, "utf8")) as {
      regions?: string[];
    };
    expect(vercelConfig.regions).toEqual(["sin1"]);
  });
});
