# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-11-26`
- **Current Phase:** `Slice 2.5 Hardening Implemented & Verified (69/69 PASS) — Ready to Commit & Start Slice 3`
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`** (Feature Freeze `2026-11-30`), Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`, `npm 11.12.1`; PowerShell ExecutionPolicy blocks `npm.ps1`/`npx.ps1` so **always execute `npm.cmd` and `npx.cmd`**. Local `.env` points to Neon `dev` branch (never read/printed/committed per Zero-Leak).

## 1. Verified Progress
- `[IMPLEMENTED]` **Slice 0 + Slice 0.5 (`11/11` PASS, committed at `ebcaca0`).**
- `[IMPLEMENTED]` **Slice 1 + Slice 1.1 (`37/37` base tests, dev DB migrated, committed at `5f0e253`).**
- `[IMPLEMENTED]` **Slice 2 (`15/15` base tests, committed at `4af30de` / `753a009`).**
- `[IMPLEMENTED]` **Slice 2.5 Hardening (`+6` new tests, tích lũy `69/69 PASS`, uncommitted working tree):**
  - `src/lib/core/rule-engine.ts`: Đưa phân tích QR lên trước Prompt Injection & Summary để xử lý đúng **Quishing URL-QR** (không phạt nhầm `+45 INVALID_CRC` khi QR chứa URL `.apk` hay domain trần `vneid-capnhat.top/app.apk`; giữ `evidenceBundle.vietqr = null`; giữ URL ngân hàng chính thức ở `ALLOW (0)` và gắn `+15 NON_VIETQR_URL_PAYLOAD` với URL ngoài sạch; quét URL trong Tag 62.08 `purpose`; quét Prompt Injection cả trên `purpose` lẫn payload QR không phải VietQR; điền `merchantName` đã `maskPiiText()`).
  - `src/lib/db/schema.ts`: Chỉ bổ sung `merchantName?: string | null` vào TS interface `EvidenceVietQrJson` (không đổi cột SQL / không sinh migration mới).
  - `src/lib/core/gemini-analyzer.ts` & `src/app/api/analyze/route.ts`: Nâng timeout `8.5s` Primary / `8.0s` Fallback, tách rõ `fallback_timeout` và log Zero-Leak; hiệu chuẩn `SYSTEM_INSTRUCTION` loại false positive trên ca cá nhân/ảnh QR sạch; đồng bộ toán học `riskScore <-> verdict` (`verdictFromScore` + `minScoreForVerdict` bảo toàn Monotonic Safety Floor); tách song ngữ `manipulationTacticsVi/En`, bổ sung `extractedRecipientName`, `extractedChatSummaryVi/En` hậu kiểm `maskPiiText()`; dùng `[OCR] <tóm tắt>` cho `masked_input_summary` ở `scan_cases` khi ảnh có nội dung chat.
  - `src/lib/client/qr-and-image.ts` & `src/lib/client/qr-preview.ts`: Giới hạn `1024x1280`, giữ nguyên bytes & MIME gốc khi ảnh vừa `<= 1024x1280` & `<= 350KB` hoặc khi nén JPEG làm phình file `<= 600KB`; tách parser VietQR thuần browser dùng `new TextEncoder()` cho `SafeCheckoutSandbox` (hiển thị ngân hàng, `QRIBFTTA`/`QRIBFTTC`, nút Ẩn/Hiện STK cục bộ mặc định ẩn, tên Tag 59 -> OCR -> ghi chú NAPAS) mà giữ DB/Gemini/Dossier ẩn danh PII 100%.
  - Surface 1 UI (`src/components/shield/*`, `src/components/home-shell.tsx`, `src/lib/i18n/dictionaries.ts`): Đánh dấu ô chat không bắt buộc nếu ảnh đã có nội dung; tách thông báo lỗi `429` (`Retry-After`), `413` và `400`; hiển thị thẻ OCR context, tactics theo đúng `VI | EN`, và icon `AlertTriangle` cho phản hồi `warn`/`error` khi Escalate.
- `[VERIFIED FACT]` **Verify Gate Slice 2.5 (`2026-11-26`):**
  - `npm.cmd run lint`: `0` errors / `0` warnings.
  - `npx.cmd tsc --noEmit`: `0` errors.
  - `npm.cmd test`: `3` files, **`69/69 PASS`** (`40/40` `tests/slice1_core.test.ts` + `11/11` `tests/slice0_smoke.test.ts` + `18/18` `tests/slice2_analyze.test.ts`, `999ms`).
  - `npm.cmd run build`: Next.js `16.4.6` Turbopack build PASS (`/`, `/_not-found`, `ƒ /api/analyze`, `ƒ /api/cases/[id]/escalate`, `ƒ /api/health`, `/workspace`).
  - `gitleaks detect --source . -v` (`6` commits) & `gitleaks dir` (`src`, `tests`, `drizzle`, `.env.example`, `public`): **`no leaks found`**.
- `[MISSING — NEXT]` **Slice 3 (Surface 2 Fraud Ops Workspace `/workspace` + Feature Freeze `30/11`):** Bàn làm việc chuyên viên (`Case Queue` ẩn danh PII dùng `document.visibilityState` polling `4-5s`, `@xyflow/react` Fraud Entity Graph, AI Rule Proposal + Historical Backtest preview + Approve đẩy live sang Surface 1) & chạy Golden Eval Dataset `40` mẫu VN.

## 2. Next Actions (Slice 3)
1. **Commit mốc Slice 2.5** (user review & commit):
   `git add -A; git status --short; git commit -m "fix(slice2.5): harden Quishing URL-QR, Gemini OCR calibration, local QR preview, and image passthrough"`
2. **Slice 3 (Surface 2 Fraud Ops Workspace + Vòng lặp Approve Rule Live):**
   - Bổ sung queries Surface 2 (`getEscalatedAndOpenCasesWithIocs`, `buildEntityGraphData`, `proposeRuleFromCase`, `approveAndActivateFraudRule`) dùng `AppDb` không `.transaction()`.
   - Dựng API Routes cho Surface 2 (case queue, entity graph, backtest preview, approve rule, demo 1-click analyst session).
   - Dựng giao diện `/workspace` (`@xyflow/react` Entity Graph, Case Queue visibility-aware polling `4-5s`, Backtest table + Approve live -> kiểm chứng vòng lặp Kịch bản #2 *COOLING-OFF -> Escalate -> Approve -> BLOCK*).
