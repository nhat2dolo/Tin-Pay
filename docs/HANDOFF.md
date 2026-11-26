# SESSION HANDOFF — Tin Pay (MoMo Tech Contest 2026)

- **Session Date:** `2026-11-26`
- **Workspace:** `C:\Users\NC\Projects\momo-tech-2026`
- **Completed (Slice 2.5 — Quishing URL-QR, Gemini OCR & Timeout Calibration, Local QR Preview, No-Bloat Image Cap):**
  - `src/lib/core/rule-engine.ts` & `src/lib/db/schema.ts`: Added pre-summary URL-QR detection for non-VietQR payloads (e.g., `.apk` and bare domains without bogus `+45 INVALID_CRC` penalty, keeping official bank URLs `ALLOW (0)` and benign external URLs `+15 NON_VIETQR_URL_PAYLOAD`), Tag 62.08 `purpose` URL forensics, QR prompt-injection scanning across `purpose` and non-VietQR payloads, and optional `merchantName` in `EvidenceVietQrJson` (`maskPiiText()`-sanitized). Zero SQL/migration changes; `/workspace` untouched.
  - `src/lib/core/gemini-analyzer.ts` & `src/app/api/analyze/route.ts`: Tuned circuit breaker timeouts (`8,500ms` primary -> `8,000ms` fallback -> Tier 1 HTTP 200) with explicit `fallback_timeout` classification; calibrated `SYSTEM_INSTRUCTION` against clean-case false positives; added strict `riskScore <-> verdict` mathematical sync + Monotonic Safety Floor; split `manipulationTacticsVi` / `manipulationTacticsEn`; added `maskPiiText()`-checked OCR fields (`extractedRecipientName`, `extractedChatSummaryVi`, `extractedChatSummaryEn`) and `[OCR]` summary persistence for image scans.
  - `src/lib/client/qr-and-image.ts` & `src/lib/client/qr-preview.ts`: Reduced image bounding cap to `1024x1280` with `<= 350KB` passthrough / no-bloat original-MIME retention under `600KB`; added pure-browser `parseVietQrClientPreview()` using `new TextEncoder()` (no Node `Buffer`) for local `SafeCheckoutSandbox` Bank / `QRIBFTTA` / `QRIBFTTC` / Show-Hide account / Tag 59 -> OCR -> NAPAS preview while keeping Postgres/Gemini/Dossier 100% PII-masked.
  - `src/components/home-shell.tsx`, `src/components/shield/*`, `src/lib/i18n/dictionaries.ts`: Distinguished HTTP `429` (`Retry-After`), `413`, and `400` client errors; marked chat input optional when screenshot contains chat; added OCR context card and localized tactics in `VerdictPanel` with `AlertTriangle` on escalate warnings/errors; kept full `VI | EN` parity.
- **Verification (`2026-11-26`, Windows `.cmd`):**
  - `npm.cmd run lint`: PASS (`0` errors, `0` warnings).
  - `npx.cmd tsc --noEmit`: PASS (`0` errors).
  - `npm.cmd test`: PASS (**`69/69 PASS`**: `40/40` `tests/slice1_core.test.ts` + `11/11` `tests/slice0_smoke.test.ts` + `18/18` `tests/slice2_analyze.test.ts`, `999ms`).
  - `npm.cmd run build`: PASS (`Next.js 16.4.6` Turbopack; `/`, `/_not-found`, `ƒ /api/analyze`, `ƒ /api/cases/[id]/escalate`, `ƒ /api/health`, `/workspace`).
  - `gitleaks detect --source . -v` (`6` commits) & `gitleaks dir` (`src`, `tests`, `drizzle`, `.env.example`, `public`): PASS (`no leaks found`).
- **Ready-to-Run Commit Command for User before Slice 3:**
  ```powershell
  git add -A; git status --short; git commit -m "fix(slice2.5): harden Quishing URL-QR, Gemini OCR calibration, local QR preview, and image passthrough"
  ```
- **First Command for Slice 3 Session inside `C:\Users\NC\Projects\momo-tech-2026`:**
  > Đọc `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DECISIONS.md` và triển khai **Slice 3 (Surface 2 `/workspace` Fraud Ops: PII-Masked Case Queue polling `visibilityState`, `@xyflow/react` Fraud Entity Graph, AI Rule Proposal + Historical Backtest preview + Approve Live -> kiểm chứng vòng lặp Demo #2 `COOLING-OFF -> Escalate -> Approve -> BLOCK`)**; lưu ý trên Windows gọi `npm.cmd` và `npx.cmd`.
