# SESSION HANDOFF — Tin Pay (MoMo Tech Contest 2026)

- **Session Date:** `2026-11-26`
- **Workspace:** `C:\Users\NC\Projects\momo-tech-2026`
- **Completed (Slice 3 + Slice 3.1 Polish — Surface 2 Fraud Ops Workspace `/workspace`, Fraud Entity Graph, Rule Proposer + Historical Backtest, Closed Loop):**
  - **Red-Team & OCR Gating (`src/lib/core/rule-engine.ts`, `src/lib/core/gemini-analyzer.ts`):** Only treat QR payload as URL-QR (`isUrlQr = true`, skip `+45 INVALID_CRC`) when `!trimmedQr.startsWith("000201")`; gate `extractedRecipientName` / `extractedChatSummaryVi` / `extractedChatSummaryEn` on `Boolean(input.image)` so text-only scans return `null`.
  - **Demo Ops Auth (`src/lib/core/ops-session.ts`):** Stateless `tinpay_ops_session` (`HttpOnly; SameSite=Lax; Path=/`) signed with HMAC-SHA256 + `timingSafeEqual`, fail-closed when `NODE_ENV === "production"` without `IOC_HMAC_SECRET`.
  - **Surface 2 Core (`src/lib/core/entity-graph.ts`, `src/lib/core/rule-proposer.ts`):** `buildFraudEntityGraph()` builds a Zero-PII-Leak 3-column `@xyflow/react` graph highlighting `Hub IOCs (degree >= 2)`; `extractDeterministicRuleCandidates()` enforces `ioc.entityKey` (64-char hex) for `bank_account_hmac`/`phone_hmac` and readable `ioc.entityDisplay` for `domain`/`scam_pattern`; `proposeAndBacktestRules()` runs `runHistoricalBacktest()`, uses `GEMINI_PRIMARY_MODEL` with `7_000ms` timeout (clean deterministic fallback), sets `recommendedIndex = -1` when `scanCase.verdict === "ALLOW"`, and distinguishes `Targeted Zero-Day · 0% FPR`.
  - **Queries & 7 APIs (`src/lib/db/queries.ts`, `src/app/api/workspace/**`):** Added `getWorkspaceSnapshot` (sorting rules with `approved_at DESC NULLS LAST`), `getScanCaseWithIocsById`, `getHistoricalTransactionsForBacktest`, `approveFraudRule` (server-side re-backtest + upsert deduplication + `<4`-char keyword check + `>10%` `HIGH_FALSE_POSITIVE_GUARD`), `archiveFraudRule`, `resolveScanCase` — all using `AppDb` without `.transaction()`, protected by `tinpay_ops_session` (`401`) + rate limiting + `Cache-Control: no-store`.
  - **Surface 2 UI (`src/app/globals.css`, `src/components/workspace-shell.tsx`, `src/components/workspace/*`, `src/lib/i18n/dictionaries.ts`):** Forced `color-scheme: light` + `@xyflow/react@13.0.3` `forceColorMode="light"` (`Position.Right`/`Left`, `fitViewOptions={{ padding: 0.16 }}`, `nodesDraggable={false}`, `nodesConnectable={false}`, `elementsSelectable={true}`), extracted 6-digit BIN via `extractBankBinFromDisplay()`, redesigned 4-tier layout with lazy-loaded full-width Entity Graph (`h-[430px]`) + side Inspector, clean `ALLOW` amber caution banner, cleared stale `Case #` badge on Custom Backtest, smooth scroll to backtest, localized `loadingSession`, Neon Compute Guard (`5s` polling only when `authenticated && visible && !paused` + `10m` inactivity cutoff), and full `VI | EN` parity.
  - **Scope `OUT` Preserved:** Zero edits to Surface 1 (`src/components/home-shell.tsx`, `src/components/shield/*`), `src/app/layout.tsx`, `src/components/workspace/case-queue-panel.tsx`, `src/lib/db/schema.ts`, `drizzle/*`, or `package.json`.
- **Verification (`2026-11-26`, Windows `.cmd`):**
  - `npm.cmd run lint`: PASS (`0` errors, `0` warnings).
  - `npx.cmd tsc --noEmit`: PASS (`0` errors).
  - `npm.cmd test`: PASS (**`79/79 PASS`**: `41/41` `tests/slice1_core.test.ts` + `11/11` `tests/slice0_smoke.test.ts` + `19/19` `tests/slice2_analyze.test.ts` + `8/8` `tests/slice3_workspace.test.ts`, `1.26s`).
  - `npm.cmd run build`: PASS (`Next.js 16.4.6` Turbopack; `/`, `/workspace`, `/api/analyze`, `/api/cases/[id]/escalate`, `/api/health`, `/api/workspace/*`).
  - `gitleaks detect --source . -v` (`7` commits) & `gitleaks dir` (`src`, `tests`, `drizzle`, `.env.example`, `public`): PASS (`no leaks found`).
- **Ready-to-Run Commit Command for User before Slice 4:**
  ```powershell
  git add -A; git status --short; git commit -m "feat(slice3): add Surface 2 Fraud Ops workspace, entity graph, rule proposer/backtest, and closed loop"
  ```
- **First Command for Slice 4 Session inside `C:\Users\NC\Projects\momo-tech-2026`:**
  > Đọc `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DECISIONS.md` và triển khai **Slice 4 (Golden Eval Dataset `40` mẫu VN, hoàn thiện `README.md` Compliance Điều 12 & 28, kiểm chứng Neon Dev end-to-end và chuẩn bị deploy Vercel + Neon Production)**; lưu ý trên Windows gọi `npm.cmd` và `npx.cmd`.
