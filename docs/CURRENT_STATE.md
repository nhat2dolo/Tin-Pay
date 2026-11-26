# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-11-26`
- **Current Phase:** `Slice 3 + 3.1 Polish Implemented & Verified (79/79 PASS) — Ready to Commit & Start Slice 4 (Golden Eval + Live Deploy)`
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`** (Feature Freeze `2026-11-30`), Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`, `npm 11.12.1`; PowerShell ExecutionPolicy blocks `npm.ps1`/`npx.ps1` so **always execute `npm.cmd` and `npx.cmd`**. Local `.env` points to Neon `dev` branch (never read/printed/committed per Zero-Leak).

## 1. Verified Progress
- `[IMPLEMENTED]` **Slice 0 + Slice 0.5 (`11/11` base tests, committed at `ebcaca0`).**
- `[IMPLEMENTED]` **Slice 1 + Slice 1.1 (`37/37` base tests, dev DB migrated, committed at `5f0e253`).**
- `[IMPLEMENTED]` **Slice 2 (`15/15` base tests, committed at `4af30de` / `753a009`).**
- `[IMPLEMENTED]` **Slice 2.5 Hardening (`+6` tests, tích lũy `69/69`, committed at `e2d9a1f`).**
- `[IMPLEMENTED]` **Slice 3 + Slice 3.1 Polish (`+10` tests mới so với Slice 2.5, tích lũy `79/79 PASS`, uncommitted working tree):**
  - `src/lib/core/rule-engine.ts`: Vá Red-Team `000201` CRC bypass (chỉ bỏ phạt `+45 INVALID_CRC` khi `!trimmedQr.startsWith("000201")`; chuỗi `000201` lỗi CRC vẫn phạt `INVALID_CRC` đồng thời quét URL nhúng).
  - `src/lib/core/gemini-analyzer.ts`: Gate `extractedRecipientName` & `extractedChatSummaryVi/En` theo `Boolean(input.image)` để ca text-only (Demo #2) trả `null` sạch, không hiện nhầm thẻ OCR ảnh.
  - `src/lib/core/ops-session.ts`: Xác thực phiên chuyên viên Demo `HttpOnly; SameSite=Lax; Path=/` cookie `tinpay_ops_session` ký `HMAC-SHA256` (`timingSafeEqual`, fail-closed ở production nếu thiếu `IOC_HMAC_SECRET`, `0` gói mới).
  - `src/lib/core/entity-graph.ts`: Hàm thuần `buildFraudEntityGraph()` dựng bố cục 3 cột Case <-> Hub IOC (`degree >= 2`) <-> Leaf IOC cho `@xyflow/react`, Zero-PII-Leak.
  - `src/lib/core/rule-proposer.ts`: Trích xuất `1–3` ứng viên deterministic (tách `bank_account_hmac`/`phone_hmac` lấy `ioc.entityKey` 64-char hex, `domain`/`scam_pattern` lấy `ioc.entityDisplay` đọc được), gọi `GEMINI_PRIMARY_MODEL` (`gemini-3.5-flash-lite`) timeout `7_000ms` (fallback sạch deterministic), trả `sourceCaseVerdict` & `isCleanSourceCase` (`recommendedIndex = -1` khi ca gốc là `ALLOW`) + nhãn `Zero-Day đích danh · 0% FPR`.
  - `src/lib/db/queries.ts`: Bổ sung `getWorkspaceSnapshot()` (sắp xếp rule theo `approved_at DESC NULLS LAST` để rule vừa duyệt nổi lên đỉnh Active Rules), `getScanCaseWithIocsById()`, `getHistoricalTransactionsForBacktest()`, `approveFraudRule()`, `archiveFraudRule()`, `resolveScanCase()` 100% dùng `AppDb` không `.transaction()` và 0 server-RAM cache.
  - `7` API Routes (`/api/workspace/*`): `session` (`GET/POST/DELETE`), `overview` (`GET` khóa `401`), `seed` (`POST`), `rules/backtest` (`POST`), `rules/approve` (`POST` chặn `< 4` ký tự keyword & `HIGH_FALSE_POSITIVE_GUARD` khi `FPR > 10%` trừ khi có xác nhận), `rules/[id]/archive` (`POST`), `cases/[id]/resolve` (`POST`) — đều `Cache-Control: no-store`, rate-limited, Zod v4 `.issues`.
  - Surface 2 UI 4 tầng High-Density (`src/app/globals.css`, `src/components/workspace-shell.tsx`, `src/components/workspace/*`, `src/lib/i18n/dictionaries.ts` song ngữ `VI | EN`): Khóa `color-scheme: light` + `<ReactFlow forceColorMode="light" fitViewOptions={{ padding: 0.16 }}>` (`Position.Right`/`Left`, `nodesDraggable=false`, `nodesConnectable=false`, `elementsSelectable`), trích 6-digit BIN từ `"MB (970422)"`, tái cấu trúc 4 tầng đưa Entity Graph (`h-[430px]`) full-width ra chính giữa + Inspector bên cạnh + `scrollIntoView` + clear `selectedCaseId` trên Custom Backtest + lazy-load `EntityGraphPanel` bằng `next/dynamic({ ssr: false })` + dịch `loadingSession`.
- `[VERIFIED FACT]` **Verify Gate Slice 3 + 3.1 (`2026-11-26`):**
  - `npm.cmd run lint`: `0` errors / `0` warnings.
  - `npx.cmd tsc --noEmit`: `0` errors.
  - `npm.cmd test`: `4` files, **`79/79 PASS`** (`41/41` `tests/slice1_core.test.ts` + `11/11` `tests/slice0_smoke.test.ts` + `19/19` `tests/slice2_analyze.test.ts` + `8/8` `tests/slice3_workspace.test.ts`, `1.26s`).
  - `npm.cmd run build`: Next.js `16.4.6` Turbopack build PASS (`/`, `/workspace`, `/api/analyze`, `/api/cases/[id]/escalate`, `/api/health`, `/api/workspace/*`).
  - `gitleaks detect --source . -v` (`7` commits) & `gitleaks dir` (`src`, `tests`, `drizzle`, `.env.example`, `public`): **`no leaks found`**.
- `[MISSING — NEXT]` **Slice 4 (Golden Eval Dataset `40` mẫu VN + README Disclosure/Architecture + Production Verification & Vercel/Neon Live Deploy trước Feature Freeze `30/11`).**

## 2. Next Actions (Slice 4)
1. **Commit mốc Slice 3** (user review & commit):
   `git add -A; git status --short; git commit -m "feat(slice3): add Surface 2 Fraud Ops workspace, entity graph, rule proposer/backtest, and closed loop"`
2. **Slice 4 (Golden Eval + Compliance README + Production Deploy Check):**
   - Kiểm thử tay toàn bộ vòng lặp đóng trên `npm.cmd run dev` kết hợp Neon `dev` (Seed 1-click -> Demo #2 `COOLING_OFF` -> Escalate -> Backtest -> Approve -> Surface 1 `BLOCK`).
   - Dựng Golden Eval Dataset `40` mẫu VN đo Precision/Recall/FPR & False Positive Rate mục tiêu.
   - Hoàn thiện mục `Pre-Existing Assets Disclosure` & `AI Tools & Models Used` trong `README.md` theo Điều 12 & 28, rồi deploy production (Vercel + Neon production branch với migration đã duyệt).
