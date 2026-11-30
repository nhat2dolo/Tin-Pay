# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-11-30`
- **Current Phase:** `Slice 4A.2 (Differentiator Algorithms, 4 Micro-Fixes & Telemetry) + Multi-AI Docs Sync Implemented & Verified (92/92 PASS) — Ready to Commit before Feature Freeze & Proceed to Slice 4B (Golden Eval + Live Deploy)`
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`** (Feature Freeze `2026-11-30`), Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`, `npm 11.12.1`; PowerShell ExecutionPolicy blocks `npm.ps1`/`npx.ps1` so **always execute `npm.cmd` and `npx.cmd`**. Local `.env` points to Neon `dev` branch (never read/printed/committed per Zero-Leak).

## 1. Verified Progress
- `[IMPLEMENTED]` **Slice 0 + Slice 0.5 (`11/11` base tests, committed at `ebcaca0`).**
- `[IMPLEMENTED]` **Slice 1 + Slice 1.1 (`37/37` base tests, dev DB migrated, committed at `5f0e253`).**
- `[IMPLEMENTED]` **Slice 2 (`15/15` base tests, committed at `4af30de` / `753a009`).**
- `[IMPLEMENTED]` **Slice 2.5 Hardening (`+6` tests, tích lũy `69/69`, committed at `e2d9a1f`).**
- `[IMPLEMENTED]` **Slice 3 + Slice 3.1 Polish (`+10` tests, tích lũy `79/79`, committed at `8a6cfda`).**
- `[IMPLEMENTED]` **Slice 4A-Hardening (`+8` tests mới, tích lũy `87/87 PASS`, uncommitted working tree):**
  - **Production Security (`src/lib/env.ts`, `.env.example`, `src/lib/core/ops-session.ts`, `next.config.ts`, `src/app/api/workspace/**`, `src/app/api/analyze/route.ts`, `src/components/home-shell.tsx`, `src/components/workspace-shell.tsx`, `src/lib/i18n/dictionaries.ts`):**
    - Bổ sung `OPS_ACCESS_CODE` & `OPS_SESSION_SECRET`; `resolveOpsSessionPepper()` ưu tiên `OPS_SESSION_SECRET` -> fallback `IOC_HMAC_SECRET` -> fail-closed ở `production`. Thêm `verifyOpsPasscode()` (SHA-256 + `timingSafeEqual`) và `isTrustedOrigin()` kiểm tra `Origin` khớp `X-Forwarded-Host` / `Host`.
    - `/api/workspace/session` trả `passcodeRequired`, kiểm tra passcode (`401 INVALID_PASSCODE`, fail-closed `503 OPS_ACCESS_CODE_UNCONFIGURED` khi `production` thiếu `OPS_ACCESS_CODE`, giữ 1-click ở dev/test); `/workspace` hiện `<input type="password">` khi `passcodeRequired === true`. Khóa CSRF `403 INVALID_ORIGIN` trên tất cả mutation endpoints `/api/workspace/{session,seed,rules/backtest,rules/approve,rules/[id]/archive,cases/[id]/resolve}`.
    - `POST /api/analyze` ghi nhận `rulesUnavailable`, bọc `evaluateTier1Scan()` trong `try/catch` trả `503 SERVICE_MISCONFIGURED` khi production thiếu `IOC_HMAC_SECRET`, cắt trần `maskedInputSummary <= 1_500`, và cắt `?query`/`#fragment` trong `evidenceBundle.urls[].rawUrl` (`origin + pathname`) trước khi lưu `scan_cases`.
    - Bổ sung `Content-Security-Policy` trong `next.config.ts` (cho phép `'wasm-unsafe-eval'` cho `zxing_reader.wasm`, chỉ bật `'unsafe-eval'` ngoài production), gỡ nút `<a href="/api/health">` khỏi Surface 1 hero, thêm ghi chú NĐ 13/2023 vào `shield.uploadRules` (`VI | EN`).
  - **Evasion & Accuracy Hardening (`src/lib/core/gemini-analyzer.ts`, `src/lib/core/vietqr.ts`, `src/lib/core/url-forensics.ts`, `src/lib/core/rule-engine.ts`, `src/lib/core/prompt-guard.ts`):**
    - `buildFallbackOutput()` nâng ca **image-only** có `tier1.verdict === "ALLOW"` lên tối thiểu **`WARN (30)`** kèm giải thích trung thực VI/EN khi AI thị giác gián đoạn (ca `!params.image` `ALLOW` giữ nguyên `0`).
    - `vietqr.ts`: từ chối duplicate TLV tags (`DUPLICATE_TLV_TAG`), validate Tag 54 theo `/^\d{1,13}(?:\.\d{1,2})?$/`, cảnh báo `SUSPICIOUS_MERCHANT_NAME_BIDI` (`+25`) khi Tag 59 chứa zero-width/BiDi.
    - `url-forensics.ts` & `rule-engine.ts`: nâng trọng số `APK_MALWARE_DOWNLOAD` (`85`) và `AT_SYMBOL_CREDENTIAL_DECEPTION` (`80`), hỗ trợ `.xapk`/`.apkm`, `decodeURIComponent` bắt `app%2Eapk`, khử `[.]` + zero-width trong `extractUrlsFromText()`, ưu tiên URL non-official trước khi cắt 10 chống flood allowlist, mở rộng allowlist + brand + `<brand><co_keyword>`, vá false positive `gdtech.vn`, phân biệt hướng lệch Tag 54 với dung sai `<= 1_000` VND (`65` / `35` / `25`), dùng `\b` giảm false positive regex tiếng Việt, thêm `IMPERSONATION_UTILITY_EVN` (`40`), thu hẹp `VI_VERDICT_OVERRIDE`, và mask STK gạch ngang (`1903-1234-5678 -> ****5678`) mà vẫn giữ ngày ISO (`2026-11-24`) và tiền tệ (`5.000.000`).
  - **Bất biến giữ nguyên:** Monotonic Safety Floor intact; `0` gói npm mới; vẫn lưu `scan_cases` cho ca `ALLOW` (`<= 1_500` ký tự); không đụng schema/drizzle/Safe Checkout UI.
- `[IMPLEMENTED]` **Docs Sync & Slice 4A.2 (`2026-11-30`, `+5` tests mới, tích lũy `92/92 PASS`, uncommitted working tree):**
  - Đồng bộ tài liệu đa-AI: `AGENTS.md`, `docs/DECISIONS.md` (`ADR-003`, `ADR-004`), `docs/ARCHITECTURE_MAP.md`, `README.md`.
  - **4 Micro-Fixes (`src/lib/core/url-forensics.ts`, `src/lib/core/rule-engine.ts`):** thêm `viettelpost.vn`, `jtexpress.vn`, brand `vnpt`, từ khóa `thanhtoan`/`tangqua`/`247` kèm `NORMALIZED_SHORT_BRAND_CO_KEYWORDS` bắt biến thể homoglyph chứa chữ số; gỡ `cai app|tai app` khỏi `IMPERSONATION_POLICE_VNEID`; thêm 6 cụm remote-access (`bat tro nang`, `nguon khong xac dinh`, `chia se man hinh`, `anydesk`, `teamviewer`, `ultraviewer`) ở `APK_MALWARE_LURE`; giữ `the hoi vien` chỉ khớp kèm ngữ cảnh shipper/trừ tiền.
  - **Cross-Modal Contradiction Engine & Noisy-OR Fusion (`src/lib/core/rule-engine.ts`):** thêm `REFUND_LURE_WITH_OUTBOUND_QR` (`60`) và `INSTITUTION_CLAIM_TO_PERSONAL_QR` (`30`), hiệu chuẩn `FAKE_SHIPPER_FEE`/`FAKE_RECEIPT_FAMILY` (`40`), và xuất `computeNoisyOrRiskScore()` giữ Hard Floor cho `maxUrlScore >= 80` và `activeRules`.
  - **Weighted BFS Fraud Campaign Clustering (`src/lib/core/entity-graph.ts`, `src/components/workspace/entity-graph-panel.tsx`, `src/lib/i18n/dictionaries.ts`):** chỉ `bank_account`/`phone`/`domain` (`precisionWeight = 1.0`) được làm Hub (`isHub = true`); tách `bank_bin`/`scam_pattern` (`0.25`) khỏi Hub/Campaign; BFS gom các ca `verdict !== "ALLOW"` tạo `campaigns: FraudCampaignCluster[]` + nút 1-click **"Backtest nút trung tâm"** trên UI.
  - **Latency Telemetry (`src/app/api/analyze/route.ts`, `src/components/shield/types.ts`):** đo và trả `latencyBreakdown: { dbReadMs, tier1Ms, aiMs, dbWriteMs }`.
- `[VERIFIED FACT]` **Verify Gate Slice 4A.2 (`2026-11-30`):**
  - `npm.cmd run lint`: `0` errors / `0` warnings.
  - `npx.cmd tsc --noEmit`: `0` errors.
  - `npm.cmd test`: `4` files, **`92/92 PASS`** (`49/49` `tests/slice1_core.test.ts` + `21/21` `tests/slice2_analyze.test.ts` + `12/12` `tests/slice0_smoke.test.ts` + `10/10` `tests/slice3_workspace.test.ts`, `1.16s`).
  - `npm.cmd run build`: Next.js `16.4.6` Turbopack build PASS (`/`, `/workspace`, `/api/*`).
  - `gitleaks detect --source . -v` (`8` commits) & `gitleaks dir --redact` (`src`, `tests`, `docs`): **`no leaks found`**.
- `[MISSING — NEXT]` **Slice 4B (Golden Eval Dataset `40` mẫu VN + cập nhật `README.md` live URL + Production Deploy Vercel/Neon).**

## 2. Next Actions (Slice 4B)
1. **Commit mốc Slice 4A + 4A.2** (user review & commit):
   `git add -A; git status --short; git commit -m "feat(slice4a): harden prod security/evasion, add Noisy-OR fusion, BFS campaigns, telemetry, and sync docs"`
2. **Slice 4B (Golden Eval + Compliance README + Production Deploy):**
   - Dựng Golden Eval Dataset `>= 40` mẫu VN đo Precision/Recall/FPR thực tế sau gói Slice 4A.
   - Hoàn thiện mục `Pre-Existing Assets Disclosure` & `AI Tools & Models Used` trong `README.md` theo Điều 12 & 28.
   - Thiết lập `OPS_ACCESS_CODE`, `OPS_SESSION_SECRET`, `IOC_HMAC_SECRET`, Vercel Firewall rate-limit & Neon production branch migration khi deploy live.
