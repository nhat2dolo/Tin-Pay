# SESSION HANDOFF — Tin Pay (MoMo Tech Contest 2026)

- **Session Date:** `2026-11-30`
- **Workspace:** `C:\Users\NC\Projects\momo-tech-2026`
- **Completed (Slice 4A-Hardening + Multi-AI Docs Sync + Slice 4A.2 Algorithms & Telemetry):**
  - **Slice 4A.2 — Differentiator Algorithms, 4 Micro-Fixes & Telemetry (`2026-11-30`):**
    - `src/lib/core/url-forensics.ts`: Added `"viettelpost.vn"` & `"jtexpress.vn"` to `OFFICIAL_VN_ALLOWLIST`, `"vnpt"` to `PROTECTED_BRANDS`, `"thanhtoan"`, `"tangqua"`, `"247"` to `SHORT_BRAND_CO_KEYWORDS`, plus `NORMALIZED_SHORT_BRAND_CO_KEYWORDS` so alphanumeric suffixes like `momo247.com` match alongside homoglyph normalization.
    - `src/lib/core/rule-engine.ts`: Removed `cai app|tai app` from `IMPERSONATION_POLICE_VNEID`, added 6 VN remote-control phrases (`bat tro nang`, `nguon khong xac dinh`, `chia se man hinh`, `anydesk`, `teamviewer`, `ultraviewer`) to `APK_MALWARE_LURE`, tightened `the hoi vien` in `FAKE_SHIPPER_FEE`, added Cross-Modal signals `REFUND_LURE_WITH_OUTBOUND_QR` (`60`) & `INSTITUTION_CLAIM_TO_PERSONAL_QR` (`30`), calibrated `FAKE_SHIPPER_FEE`/`FAKE_RECEIPT_FAMILY` (`40`), and exported `computeNoisyOrRiskScore()` with `maxUrlScore >= 80` & active-rule floors preserved.
    - `src/lib/core/entity-graph.ts`, `src/components/workspace/entity-graph-panel.tsx`, `src/lib/i18n/dictionaries.ts`: Separated High-Precision Identity IOCs (`bank_account`, `phone`, `domain`, `precisionWeight = 1.0`, Hub-eligible) from coarse context IOCs (`bank_bin`, `scam_pattern`, `0.25`, `isHub = false`), added **BFS Connected Components** over `verdict !== "ALLOW"` cases to populate `campaigns: FraudCampaignCluster[]` + `pivotIoc`, and added the 1-click **"Backtest Pivot IOC"** campaign strip above the ReactFlow canvas.
    - `src/app/api/analyze/route.ts` & `src/components/shield/types.ts`: Added `performance.now()` instrumentation returning `latencyBreakdown: { dbReadMs, tier1Ms, aiMs, dbWriteMs }`.
    - **Multi-AI Docs Sync:** Updated `AGENTS.md` (Hard Invariants & Boot Protocol), `README.md` (Điều 12 & 28 disclosures, env table, Decree 13/2023), `docs/DECISIONS.md` (`ADR-003` & `ADR-004`), and created `docs/ARCHITECTURE_MAP.md`.
  - **Earlier in Session (`Slice 4A-Hardening`):** OPS_ACCESS_CODE + OPS_SESSION_SECRET + `isTrustedOrigin` `403` CSRF guards, CSP `'wasm-unsafe-eval'`, `/api/analyze` `rulesUnavailable` / `503 SERVICE_MISCONFIGURED` / `maskedInputSummary <= 1_500` / URL `origin + pathname` persistence sanitization, Image-only fallback floor `WARN 30`, VietQR `DUPLICATE_TLV_TAG` / Tag 54 regex / Tag 59 BiDi, URL `%2Eapk`/`.xapk`/`[.]`/flood prevention, and VN regex + hyphen-grouped PII fixes.
  - **Scope `OUT` Preserved:** Zero edits to `src/lib/db/schema.ts`, `drizzle/*`, `package.json`, `package-lock.json`, `src/app/layout.tsx`, `src/components/shield/{input-workbench,verdict-panel,safe-checkout-sandbox}.tsx`, `src/components/workspace-shell.tsx`, `src/lib/core/gemini-analyzer.ts` (since Slice 4A).
- **Verification (`2026-11-30`, Windows `.cmd`):**
  - `npm.cmd run lint`: PASS (`0` errors, `0` warnings).
  - `npx.cmd tsc --noEmit`: PASS (`0` errors).
  - `npm.cmd test`: PASS (**`92/92 PASS`**: `49/49` `tests/slice1_core.test.ts` + `21/21` `tests/slice2_analyze.test.ts` + `12/12` `tests/slice0_smoke.test.ts` + `10/10` `tests/slice3_workspace.test.ts`, `1.16s`).
  - `npm.cmd run build`: PASS (`Next.js 16.4.6` Turbopack).
  - `gitleaks detect --source . -v` (`8` commits) & `gitleaks dir --redact` (`src`, `tests`, `docs`): PASS (`no leaks found`).
- **Ready-to-Run Commit Command for User before Slice 4B:**
  ```powershell
  git add -A; git status --short; git commit -m "feat(slice4a): harden prod security/evasion, add Noisy-OR fusion, BFS campaigns, telemetry, and sync docs"
  ```
- **First Command for Slice 4B Session inside `C:\Users\NC\Projects\momo-tech-2026`:**
  > Đọc `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DECISIONS.md`, `docs/ARCHITECTURE_MAP.md` và triển khai **Slice 4B (Golden Eval Dataset `>= 40` mẫu VN, kiểm chứng Vercel Firewall rate-limit & deploy Neon Production + Vercel Live Demo trước `2026-12-03`)**; lưu ý trên Windows gọi `npm.cmd` và `npx.cmd`.
