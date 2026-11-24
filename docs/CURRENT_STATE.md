# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-11-25`
- **Current Phase:** `Slice 2 Implemented & Verified (63/63 PASS) — Ready to Commit & Start Slice 3`
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`** (Feature Freeze `2026-11-30`), Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`, `npm 11.12.1`; PowerShell ExecutionPolicy blocks `npm.ps1`/`npx.ps1` so **always execute `npm.cmd` and `npx.cmd`**. Local `.env` points to Neon `dev` branch (never read/printed/committed per Zero-Leak).

## 1. Verified Progress
- `[IMPLEMENTED]` **Slice 0 + Slice 0.5 (`11/11` PASS, committed at `ebcaca0`).**
- `[IMPLEMENTED]` **Slice 1 + Slice 1.1 (`37/37` tests, dev DB migrated, committed at `5f0e253`).**
- `[IMPLEMENTED]` **Slice 2 (`15/15` tests mới, tích lũy `63/63` PASS):**
  - `public/wasm/zxing_reader.wasm` (`946,598` bytes self-hosted) + `src/lib/client/qr-and-image.ts` (chặn ảnh gốc `> 15MB`, giải mã QR trên ảnh gốc qua `zxing-wasm/reader` trỏ `/wasm/zxing_reader.wasm`, nén `<canvas>` theo `maxWidth <= 1280` & `maxHeight <= 1920` xuống `< 600KB` JPEG).
  - `src/lib/env.ts` & `.env.example`: Thêm `GEMINI_PRIMARY_MODEL` (`gemini-3.5-flash-lite`) và `GEMINI_FALLBACK_MODEL` (`gemini-3.1-flash-lite`).
  - `src/lib/db/queries.ts`: `getActiveFraudRules()` (Zero RAM Cache), `persistScanCaseWithIocs()`, `escalateScanCase()` (`open -> escalated`, idempotent `escalated`, `already_resolved` guard), `seedDatabaseIdempotent()` — 100% dùng `AppDb` không `.transaction()`.
  - `src/lib/core/rule-engine.ts`: Thêm `AMOUNT_MISMATCH_QR_VS_CHECKOUT` (Tag 54 vs Checkout amount).
  - `src/lib/core/rate-limit.ts`: Sliding-window `15 req/min/IP` (giới hạn `1,000` bucket, trích xuất proxy `x-forwarded-for` / `x-real-ip`).
  - `src/lib/core/gemini-analyzer.ts`: `@google/genai` + Zod v4 `z.toJSONSchema()` (dùng `z.array().min(3).max(3)`, bóc `$schema`), `maxOutputTokens: 1024`, `temperature: 0.2`, `thinkingConfig` theo dòng model, Circuit Breaker 3 tầng (`7s` Primary -> `4s` Fallback -> Tier 1 HTTP 200), Quota Saver short-circuit trên Active `BLOCK` rule, Monotonic Safety Floor, hậu kiểm `maskPiiText()`, `fallbackReason` Zero-Leak, và trích xuất `scam_pattern` IOC.
  - API Routes: `src/app/api/analyze/route.ts` (`maxDuration = 60`, kiểm tra `imageBase64 <= 850_000` trả `413`, magic bytes JPEG/PNG/WebP khớp `imageMimeType`, `"[IMAGE_CONTEXT_SCAN]"`, DB resilient trả `HTTP 200`) & `src/app/api/cases/[id]/escalate/route.ts` (rate limit `429`, UUID `400`, `404`, `409` nếu đã `resolved`, `200` `escalated`).
  - Surface 1 Clean Light Fintech UI (`VI | EN`): `src/lib/i18n/dictionaries.ts`, `src/lib/client/demo-scenarios.ts` (5 kịch bản VN; Kịch bản #2 dùng Zero-Day Mule `889900776655` đạt `COOLING_OFF` sẵn sàng cho vòng lặp Slice 3), `src/components/home-shell.tsx`, `src/components/shield/{types,input-workbench,safe-checkout-sandbox,verdict-panel}.tsx`.
- `[VERIFIED FACT]` **Verify Gate Slice 2 (`2026-11-25`):**
  - `npm.cmd run lint`: `0` errors / `0` warnings.
  - `npx.cmd tsc --noEmit`: `0` errors.
  - `npm.cmd test`: `3` files, **`63/63 PASS`** (`15/15` `tests/slice2_analyze.test.ts` + `37/37` `tests/slice1_core.test.ts` + `11/11` `tests/slice0_smoke.test.ts`).
  - `npm.cmd run build`: Next.js `16.4.6` Turbopack build PASS (`/`, `/workspace`, `/api/analyze`, `/api/cases/[id]/escalate`, `/api/health`).
  - `gitleaks detect --source . -v` & `gitleaks dir` (`src`, `tests`, `drizzle`, `.env.example`, `public`): **`0` leaks found**.
- `[MISSING — NEXT]` **Slice 3 (Surface 2 Fraud Ops Workspace `/workspace` + Feature Freeze `30/11`):** Bàn làm việc chuyên viên (`Case Queue` ẩn danh PII dùng `document.visibilityState` polling `4-5s`, `@xyflow/react` Fraud Entity Graph, AI Rule Proposal + Historical Backtest preview + Approve đẩy live sang Surface 1) & chạy Golden Eval Dataset `40` mẫu VN.

## 2. Next Actions (Slice 3)
1. **Commit mốc Slice 2** (user review & commit):
   `git add -A; git status --short; git commit -m "feat(slice2): add Gemini circuit breaker, zxing-wasm client, and Surface 1 shield"`
2. **Slice 3 (Surface 2 Fraud Ops Workspace + Vòng lặp Approve Rule Live):**
   - Bổ sung queries Surface 2 (`getEscalatedAndOpenCasesWithIocs`, `buildEntityGraphData`, `proposeRuleFromCase`, `approveAndActivateFraudRule`) dùng `AppDb` không `.transaction()`.
   - Dựng API Routes cho Surface 2 (case queue, entity graph, backtest preview, approve rule, demo 1-click analyst session).
   - Dựng giao diện `/workspace` (`@xyflow/react` Entity Graph, Case Queue visibility-aware polling `4-5s`, Backtest table + Approve live -> kiểm chứng vòng lặp Kịch bản #2 *COOLING-OFF -> Escalate -> Approve -> BLOCK*).
