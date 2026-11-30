# ARCHITECTURE MAP — Tin Pay (`MoMo Tech Contest 2026`)

Tài liệu đối chiếu nhanh kiến trúc thật của mã nguồn sau Slice 0 → Slice 4A-Hardening (`[VERIFIED FACT]` — đối chiếu trực tiếp từ `src/**` và `public/`).

---

## 1. Luồng Dữ Liệu Khép Kín (Dual-Surface Closed Loop)

```mermaid
flowchart LR
  U["User Browser (Surface 1 /)"] --> C["Client Pre-Check (zxing-wasm self-hosted + Canvas <= 600KB)"]
  C -->|"POST /api/analyze"| API1["Analyze Route (Tier 1 + Gemini Circuit Breaker)"]
  API1 -->|"1. Fresh SELECT active rules (Zero RAM Cache)"| DB[("PostgreSQL / Neon Serverless (5 Tables)")]
  API1 -->|"2. Mask PII & Strip URL ?query/#frag -> INSERT"| DB
  U -->|"Escalate Case (POST /api/cases/id/escalate)"| DB
  OPS["Fraud Ops Analyst (/workspace)"] -->|"Auth Passcode + HMAC Cookie + Origin CSRF"| API2["Workspace APIs (overview/seed/backtest/approve)"]
  API2 -->|"Read Cases, IOC Graph & Historical Corpus"| DB
  API2 -->|"Re-Backtest (FPR <= 10% Guard) + Approve Live Rule"| DB
  DB -->|"Immediate Enforcement Next Scan (< 50ms)"| API1
```

---

## 2. Cơ Sở Dữ Liệu PostgreSQL — 5 Bảng Chuẩn Hóa (`src/lib/db/schema.ts`)

> **Ràng buộc Driver (`AppDb`):** `src/lib/db/client.ts` xuất `AppDb = Omit<NeonHttpDatabase<typeof schema> | NodePgDatabase<typeof schema>, "transaction">`. Tuyệt đối không dùng `.transaction()`; toàn bộ queries chạy tuần tự qua Drizzle trên Neon HTTP hoặc `pg` Pool local.

| Bảng | Mục đích & Trường chính | Chỉ mục / Ràng buộc | Quy tắc Zero-PII-Leak |
| :--- | :--- | :--- | :--- |
| **`scan_cases`** | Lưu lượt quét từ Surface 1: `id (uuid PK)`, `masked_input_summary`, `risk_score`, `verdict (ALLOW\|WARN\|COOLING_OFF\|BLOCK)`, `fallback_mode (none\|flash_lite\|deterministic_tier1)`, `evidence_bundle (jsonb)`, `status (open\|escalated\|resolved)`, `created_at` | `scan_cases_status_created_idx (status, created_at)` | `masked_input_summary` ẩn danh CCCD/SĐT/STK/QR và cắt trần `<= 1_500` ký tự; URL trong `evidence_bundle.urls[].rawUrl` chỉ lưu `origin + pathname` (cắt `?query` / `#fragment`); **không** lưu ảnh chụp gốc; vẫn lưu ca `ALLOW` để giữ nút *Escalate False Negative*. |
| **`case_iocs`** | Chuẩn hóa thực thể IOC liên kết Case <-> Graph: `id`, `case_id (FK scan_cases CASCADE)`, `entity_type (bank_account\|bank_bin\|domain\|phone\|scam_pattern)`, `entity_key`, `entity_display`, `created_at` | `case_iocs_case_entity_uniq (case_id, entity_type, entity_key)` + `case_iocs_entity_lookup_idx` | `bank_account` & `phone` băm bằng `HMAC-SHA256` 64 hex (`IOC_HMAC_SECRET`, fail-closed ở production) trong `entity_key`; `entity_display` chỉ chứa chuỗi đã mask (vd `VCB · ****7890`). |
| **`fraud_rules`** | Luật phát hiện gian lận: `id`, `name`, `status (draft\|active\|archived)`, `pattern_type (7 loại)`, `pattern_value`, `action (WARN\|COOLING_OFF\|BLOCK)`, `source_case_id (FK SET NULL)`, `backtest_summary (jsonb)`, `approved_by`, `approved_at`, `created_at` | `fraud_rules_status_idx (status)` + `fraud_rules_source_case_idx` | `bank_account_hmac` / `phone_hmac` lưu đúng 64-char hex HMAC; `domain` / `domain_keyword` / `scam_pattern` / `qr_purpose_keyword` / `bank_bin` lưu giá trị chuẩn hóa không chứa PII. |
| **`historical_transactions`** | Tập giao dịch lịch sử cho Historical Backtest (`35` mẫu seed: `20` sạch + `15` lừa đảo `5` nhóm): `id`, `tx_ref (unique)`, `is_scam`, `category`, `amount_vnd (bigint)`, `bank_bin`, `account_key_hmac`, `account_display_masked`, `domain`, `raw_signals (jsonb)`, `created_at` | `tx_ref` unique + `historical_tx_is_scam_idx (is_scam)` | Chỉ chứa dữ liệu tổng hợp ẩn danh (`account_key_hmac`, `account_display_masked`, `phoneKeyHmac`, `phoneDisplayMasked`), không có PII thật. |
| **`ops_audit_logs`** | Nhật ký kiểm toán phiên đăng nhập Surface 2 (`/workspace`): `id (uuid PK)`, `event_type (ops_audit_event_type: login_success\|login_failed\|logout)`, `actor_label`, `ip_hash`, `user_agent`, `success`, `created_at` | `ops_audit_logs_created_idx (created_at)` + `ops_audit_logs_actor_idx (actor_label)` | Không bao giờ lưu IP thô hay passcode: `ip_hash` băm bằng `HMAC-SHA256` (`hashAuditIp`); `user_agent` cắt trần `<= 200` ký tự; ghi fail-open không chặn đăng nhập khi DB lỗi. |

---

## 3. Toàn Bộ 10 API Endpoints (`src/app/api/**`)

Mọi response nhạy cảm/động đều đặt `export const dynamic = "force-dynamic"` và header `Cache-Control: no-store`. Rate limit ứng dụng dùng sliding window theo IP (`src/lib/core/rate-limit.ts`), kết hợp Vercel Firewall trên production.

| Endpoint | Method | Xác thực | Rate Limit (per IP) | Origin Guard (`isTrustedOrigin`) | Mục đích |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`/api/health`** | `GET` | Công khai cho liveness; `?deep=1` ở `production` bắt buộc `x-health-token` khớp `HEALTHCHECK_TOKEN` | Không | N/A | Liveness 0-CU (`idle_skipped`) và DB probe có kiểm soát khi `?deep=1`. |
| **`/api/analyze`** | `POST` | Công khai (validate MIME + magic bytes + `MAX_IMAGE_BASE64_CHARS`, `maxDuration = 60`) | `15 / 60s` | N/A | Truy vấn active rules từ Postgres, chạy Tầng 1 Deterministic (Cross-Modal + Noisy-OR Fusion) + Tầng 2 Gemini Circuit Breaker (luôn `HTTP 200` khi input hợp lệ; `503 SERVICE_MISCONFIGURED` nếu prod thiếu `IOC_HMAC_SECRET`), đo `latencyBreakdown` 4 mốc, lưu `scan_cases` + `case_iocs`. |
| **`/api/cases/[id]/escalate`** | `POST` | Công khai theo `UUID` hợp lệ | `15 / 60s` | N/A | Chuyển ca `open -> escalated` từ Surface 1 (409 nếu đã `resolved`, idempotent nếu đã `escalated`). |
| **`/api/workspace/session`** | `GET`, `POST`, `DELETE` | `GET`: đọc cookie; `POST`: kiểm tra `OPS_ACCESS_CODE` (`label:code` hoặc mã đơn) duyệt toàn bộ bằng SHA-256 + `timingSafeEqual` (fail-closed `503` nếu rỗng/thiếu ở prod; gán `session.sub = entry.label` chống spoofing) | `POST: 15 / 60s` | **`403 INVALID_ORIGIN`** trên `POST` & `DELETE` | Kiểm tra `passcodeRequired`, cấp/xóa cookie `tinpay_ops_session`, ghi audit `ops_audit_logs` + `console.info` + optional Discord webhook qua `after()`. |
| **`/api/workspace/overview`** | `GET` | `401 UNAUTHORIZED` (`tinpay_ops_session`) | `60 / 60s` | N/A | Trả snapshot hàng đợi ca, bảng rules (sort `approved_at DESC NULLS LAST`), thống kê và dữ liệu `FraudEntityGraphData`. |
| **`/api/workspace/seed`** | `POST` | `401 UNAUTHORIZED` | `10 / 60s` | **`403 INVALID_ORIGIN`** | Nạp idempotent tập dữ liệu seed (`35` giao dịch lịch sử + `3` rule khởi tạo). |
| **`/api/workspace/rules/backtest`** | `POST` | `401 UNAUTHORIZED` (`maxDuration = 60`) | `20 / 60s` | **`403 INVALID_ORIGIN`** | Trích ứng viên rule từ ca `caseId` hoặc rule tùy chỉnh, chạy `runHistoricalBacktest()` và gọi `GEMINI_PRIMARY_MODEL` (`7s` timeout, fallback deterministic). |
| **`/api/workspace/rules/approve`** | `POST` | `401 UNAUTHORIZED` | `20 / 60s` | **`403 INVALID_ORIGIN`** | Chặn keyword `< 4` ký tự (`400`), tự re-backtest server-side + chặn `FPR > 10%` (`HIGH_FALSE_POSITIVE_GUARD`) trừ khi `confirmHighFalsePositive: true`, upsert rule sang `active` trên Postgres. |
| **`/api/workspace/rules/[id]/archive`** | `POST` | `401 UNAUTHORIZED` + `UUID` | `20 / 60s` | **`403 INVALID_ORIGIN`** | Lưu trữ (`archived`) một rule đang có hiệu lực hoặc nháp. |
| **`/api/workspace/cases/[id]/resolve`** | `POST` | `401 UNAUTHORIZED` + `UUID` | `20 / 60s` | **`403 INVALID_ORIGIN`** | Đánh dấu ca trên Surface 2 sang `resolved`. |

---

## 4. Bản Đồ Mã Nguồn (`src/` & `public/`)

- **Lõi xử lý & bảo mật (`src/lib/core/`):**
  - `src/lib/core/prompt-guard.ts`: `normalizeForInspection()` (NFKC + strip zero-width/BiDi/control), `sandboxUntrustedInput()`, `detectPromptInjectionAttempts()`, `maskPiiText()` (QR -> `>=20` digits -> CCCD -> SĐT VN -> STK tách space/gạch ngang -> STK liền; giữ tiền & ngày ISO/VN), `extractMaskedPhones()`, `computeIocKey()`.
  - `src/lib/core/vietqr.ts`: Parser EMVCo TLV + `CRC-16/CCITT-FALSE` + bảng BIN NAPAS (`NAPAS_BIN_MAP`), từ chối `DUPLICATE_TLV_TAG`, khóa Tag `54`, gắn `SUSPICIOUS_MERCHANT_NAME_BIDI` ở Tag `59`.
  - `src/lib/core/url-forensics.ts`: Phân tích URL **Zero-SSRF** (cấm import `fetch`/`http`/`net`/`dns`), trích URL/bare domain/defanged `[.]`, decode `%2Eapk`/`.xapk`/`.apkm`, bắt `@` spoof, Punycode IDN `xn--`, Levenshtein phân tầng thương hiệu VN & ghép `<brand><co_keyword>`, suffix allowlist chặt, ưu tiên URL non-official chống flood.
  - `src/lib/core/rule-engine.ts`: Đánh giá Tầng 1 Deterministic (`< 10ms` CPU), kiểm tra active rules từ DB (short-circuit `BLOCK`/`COOLING_OFF`/`WARN`), tách URL-QR (`!startsWith("000201")`) vs tampered VietQR, lệch tiền Tag `54` có hướng (dung sai `<= 1_000` VND), heuristics tiếng Việt có `\b` (`IMPERSONATION_UTILITY_EVN`, 6 cụm remote-access ở `APK_MALWARE_LURE`), Cross-Modal Contradictions (`REFUND_LURE_WITH_OUTBOUND_QR`, `INSTITUTION_CLAIM_TO_PERSONAL_QR`), **Noisy-OR Probability Fusion** (`computeNoisyOrRiskScore()`), và 3 câu hỏi xác minh ngược.
  - `src/lib/core/gemini-analyzer.ts`: Circuit Breaker Tầng 2 (`gemini-3.5-flash-lite` `8.5s` -> `gemini-3.1-flash-lite` `8.0s` -> Tier 1 Fallback `HTTP 200`), Structured Output Zod v4, gate OCR `extracted*` theo `Boolean(input.image)`, *Monotonic Safety Floor* & *Image-Only Fallback Floor* (`WARN 30`).
  - `src/lib/core/backtest.ts`: Replay rule ứng viên trên `historical_transactions` tính `caughtScams`, `newlyCaughtScams`, `falsePositives`, `falsePositiveRate`, `precision`, `recall`.
  - `src/lib/core/entity-graph.ts`: `buildFraudEntityGraph()` dựng đồ thị 3 cột Case ↔ High-Precision Hub IOC (`bank_account`/`phone`/`domain` có `degree >= 2`) ↔ Leaf/Context IOC (`bank_bin`/`scam_pattern`, `isHub = false`) và chạy **BFS Connected Components** xuất `campaigns: FraudCampaignCluster[]` kèm `pivotIoc` không lộ PII.
  - `src/lib/core/rule-proposer.ts`: Trích 1–3 ứng viên (`entityKey` HMAC cho account/phone; `entityDisplay` cho domain/pattern), chấm backtest, gọi Gemini advisory (`7s`), ép `recommendedIndex = -1` nếu ca gốc `ALLOW`.
  - `src/lib/core/ops-session.ts` & `src/lib/core/rate-limit.ts`: Ký/xác thực `tinpay_ops_session` HMAC-SHA256, `parseOpsPasscodeEntries()`, `matchOpsPasscode()` (so sánh constant-time toàn bộ `entries`), `hashAuditIp()`, `isAllowedOpsWebhookUrl()` (Zero-SSRF Discord only), `sendOpsLoginWebhook()`, `isTrustedOrigin()`, và sliding-window rate limiter.
- **Tài nguyên Client & Browser (`src/lib/client/` & `public/`):**
  - `public/wasm/zxing_reader.wasm`: Binary WASM self-hosted giải mã QR local không qua CDN.
  - `src/lib/client/qr-and-image.ts`: Chặn `<= 15MB`, chạy `zxing-wasm` trên ảnh gốc trước khi nén `<canvas>` (`<= 1024x1280`, passthrough `<= 350KB`, trần `<= 600KB`).
  - `src/lib/client/qr-preview.ts`: Parser VietQR thuần trình duyệt (`TextEncoder`) cho Checkout Sandbox.
  - `src/lib/client/demo-scenarios.ts`: `5` kịch bản demo VN 1-Click chuẩn hóa.
- **Database, Env & Đa ngôn ngữ (`src/lib/db/`, `src/lib/i18n/`, `src/lib/env.ts`):**
  - `src/lib/env.ts`: `getServerEnv()` Zod schema fail-closed cho mọi biến môi trường.
  - `src/lib/db/`: `schema.ts`, `client.ts` (`AppDb`, dual driver `neon-http` / `pg`), `queries.ts`, `seed-data.ts`.
  - `src/lib/i18n/`: `dictionaries.ts`, `index.ts`, `locale-store.ts` (song ngữ `VI | EN`, đồng bộ leaf-key 100%).
- **Giao diện App Router (`src/app/` & `src/components/`):**
  - Pages & Chrome: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx` (`HomeShell`), `src/app/workspace/page.tsx` (`WorkspaceShell`), `src/components/app-header.tsx`.
  - Surface 1 (`/`): `src/components/home-shell.tsx`, `src/components/shield/{input-workbench.tsx, verdict-panel.tsx, safe-checkout-sandbox.tsx, types.ts}`.
  - Surface 2 (`/workspace`): `src/components/workspace-shell.tsx`, `src/components/workspace/{case-queue-panel.tsx, entity-graph-panel.tsx, rule-backtest-panel.tsx, types.ts}`.
