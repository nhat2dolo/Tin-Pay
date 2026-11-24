# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-11-24`
- **Current Phase:** `Slice 1 Patched, Migrated to Neon Dev & Verified (48/48 PASS) — Ready to Commit & Start Slice 2`
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`** (Feature Freeze `2026-11-30`), Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`, `npm 11.12.1`; PowerShell ExecutionPolicy blocks `npm.ps1`/`npx.ps1` so **always execute `npm.cmd` and `npx.cmd`**. Local `.env` points to Neon `dev` branch (never read/printed/committed per Zero-Leak).

## 1. Verified Progress
- `[IMPLEMENTED]` **Slice 0 + Slice 0.5 (`11/11` PASS, committed at `ebcaca0`).**
- `[IMPLEMENTED]` **Slice 1 + Slice 1.1 Patches & Dev Migration (`37/37` tests mới, tích lũy `48/48` PASS):**
  - `src/lib/env.ts` & `.env.example`: Thêm `IOC_HMAC_SECRET` (optional ở dev/test với `DEV_ONLY_FALLBACK_PEPPER`; fail-closed throw ở `NODE_ENV=production`).
  - `src/lib/db/schema.ts` & `drizzle/0000_magenta_the_enforcers.sql`: 4 bảng chuẩn hóa (`scan_cases`, `case_iocs`, `fraud_rules` có `source_case_id`, `historical_transactions` dùng `bigint` `amount_vnd`) + 7 enums + 6 indexes; đã áp dụng lên nhánh Neon `dev` qua `npx.cmd drizzle-kit migrate` (`[✓] migrations applied successfully!`).
  - `src/lib/db/seed-data.ts`: `buildSeedDataset()` tạo `20` giao dịch sạch + `15` giao dịch lừa đảo (5 kịch bản VN) + `3` rule mẫu dùng UUID v4 cố định (`10000000-0000-4000-8000-000000000001..0003`) và chung `computeIocKey()`.
  - `src/lib/core/prompt-guard.ts`: `normalizeForInspection()` (NFKC + strip zero-width/bidi/control), `sandboxUntrustedInput()`, `detectPromptInjectionAttempts()`, `maskPiiText()` (non-greedy `RAW_VIETQR_IN_TEXT_REGEX`, `>= 20` chữ số, CCCD, SĐT VN, STK tách cụm khoảng trắng `GROUPED_BANK_ACCOUNT_REGEX` & STK liền mạch, giữ nguyên tiền tệ & ngày tháng), `computeIocKey()`.
  - `src/lib/core/vietqr.ts`: `.trim()` trước check `<= 1024` & `CRC-16/CCITT-FALSE` (case-insensitive CRC & GUID `A000000727`), Tag `38.02` optional, `NAPAS_BIN_MAP` gồm Cake (`546034`), Ubank (`546035`), Timo (`963388`), `970454` (`BVBank`), `970438` (`BVB`).
  - `src/lib/core/url-forensics.ts`: 100% Zero-SSRF, bare domains, allowlist hậu tố chặt, phân tầng Damerau-Levenshtein theo độ dài thương hiệu + `SHORT_BRAND_CO_KEYWORDS` bổ sung `nhanthuong`, `uudai`, `khuyenmai`, `cskh`, `dangnhap`.
  - `src/lib/core/rule-engine.ts` & `src/lib/core/backtest.ts`: `evaluateTier1Scan()` + shared `matchesFraudRule()` + `runHistoricalBacktest()`, Zero-PII-Leak trên mọi output.
- `[VERIFIED FACT]` **Verify Gate Slice 1.1 (`2026-11-24`):**
  - `npx.cmd drizzle-kit migrate` (nhánh `dev` đã phê duyệt): **PASS** (`[✓] migrations applied successfully!`).
  - `npm.cmd run lint`: `0` errors / `0` warnings.
  - `npx.cmd tsc --noEmit`: `0` errors.
  - `npm.cmd test`: `2` files, **`48/48 PASS`** (`37/37` `tests/slice1_core.test.ts` + `11/11` `tests/slice0_smoke.test.ts`).
  - `npm.cmd run build`: Next.js `16.4.6` Turbopack build PASS (`/`, `/workspace`, `/api/health`).
  - `gitleaks detect --source . -v` & `gitleaks dir` trên `src/`, `tests/`, `drizzle/`, `.env.example`: **`0` leaks found**.
- `[MISSING — NEXT]` Commit mốc Slice 1, sau đó triển khai **Slice 2** (DB queries + Gemini Multimodal `/api/analyze` fallback `HTTP 200` + Client `zxing-wasm` `<600KB` + Surface 1 Safe Checkout Sandbox UI).

## 2. Next Actions (Slice 2)
1. **Commit mốc Slice 1** (user review & commit): `git add -A; git status --short; git commit -m "feat(slice1): add 4-table Drizzle schema, Tier 1 core, and dev migration"`
2. **Slice 2 (DB Queries + Tier 2 Gemini Multimodal + Surface 1 UI):**
   - Triển khai `src/lib/db/queries.ts` (dùng `AppDb`, không `.transaction()`, Zero Server-RAM Cache cho `fraud_rules`).
   - Triển khai Gemini client + `POST /api/analyze` (`export const maxDuration = 60`, `AbortController` `8-9s`, Zod v4 `z.toJSONSchema()`, fallback `HTTP 200`).
   - Triển khai client `zxing-wasm` quét QR ảnh gốc trước khi nén `< 600KB` + giao diện Surface 1 (`/`), Safe Checkout Sandbox, 5 kịch bản demo 1-click, Forensic Dossier.
