# BẢN ĐỒ KIẾN TRÚC — Tin Pay (MoMo Tech Contest 2026)

Tài liệu đối chiếu nhanh kiến trúc của mã nguồn trên nhánh `main`, đối chiếu trực tiếp từ `src/**`, `scripts/**` và `public/`.

---

## 1. Luồng dữ liệu khép kín giữa hai màn hình

```mermaid
flowchart LR
  U["Người dùng, Lá chắn Thanh toán (/)"] --> C["Kiểm tra phía trình duyệt (zxing-wasm tự lưu trữ, nén ảnh <= 600KB)"]
  C -->|"POST /api/analyze (?stream=1: NDJSON 2 pha)"| API1["Route /api/analyze (Tầng 1, uy tín IOC, truy xuất kịch bản tương tự, Gemini)"]
  API1 -->|"1. Đọc luật active mới nhất (không cache RAM) và IOC 30 ngày"| DB[("PostgreSQL / Neon Serverless (5 bảng)")]
  API1 -->|"Văn bản đã ẩn danh, từ 25 ký tự"| EMB["gemini-embedding-001 (768d) so với scam-corpus.json (45 entry int8)"]
  API1 -->|"2. Ẩn danh dữ liệu cá nhân, bỏ ?query/#fragment của URL, rồi INSERT (kèm semanticVector256)"| DB
  U -->|"Chuyển ca lên Fraud Ops (POST /api/cases/id/escalate)"| DB
  P["Đối tác (ví / ngân hàng)"] -->|"POST /api/v1/check (x-api-key, không lưu trạng thái)"| API3["Route Partner API (Tầng 1, Gemini tùy chọn)"]
  API3 -->|"Đọc luật active mới nhất (chỉ đọc)"| DB
  OPS["Chuyên viên Fraud Ops (/workspace)"] -->|"Mã truy cập, cookie HMAC, kiểm tra Origin chống CSRF"| API2["API workspace (overview, seed, backtest, approve, campaign brief)"]
  API2 -->|"Đọc ca, đồ thị IOC và kho giao dịch lịch sử"| DB
  API2 -->|"Backtest lại (chặn nếu luật chạm giao dịch sạch) và duyệt luật active"| DB
  DB -->|"Luật có hiệu lực ở lần quét kế tiếp (mục tiêu < 50ms)"| API1
```

---

## 2. Cơ sở dữ liệu PostgreSQL: 5 bảng (`src/lib/db/schema.ts`)

> **Ràng buộc Driver (`AppDb`):** `src/lib/db/client.ts` xuất `AppDb = Omit<NeonHttpDatabase<typeof schema> | NodePgDatabase<typeof schema>, "transaction">`. Tuyệt đối không dùng `.transaction()`; toàn bộ queries chạy tuần tự qua Drizzle trên Neon HTTP hoặc `pg` Pool local.

| Bảng | Mục đích & Trường chính | Chỉ mục / Ràng buộc | Quy tắc không lộ dữ liệu cá nhân |
| :--- | :--- | :--- | :--- |
| **`scan_cases`** | Lưu lượt quét từ Lá chắn Thanh toán: `id (uuid PK)`, `masked_input_summary`, `risk_score`, `verdict (ALLOW\|WARN\|COOLING_OFF\|BLOCK)`, `fallback_mode (none\|flash_lite\|deterministic_tier1)`, `evidence_bundle (jsonb)` (kèm `semanticVector256` int8 khi embedding thành công), `status (open\|escalated\|resolved)`, `created_at` | `scan_cases_status_created_idx (status, created_at)` | `masked_input_summary` ẩn danh CCCD/SĐT/STK/QR và cắt trần `<= 1_500` ký tự; URL trong `evidence_bundle.urls[].rawUrl` chỉ lưu `origin + pathname` (cắt `?query` / `#fragment`); **không** lưu ảnh chụp gốc; vẫn lưu ca `ALLOW` để giữ nút *Escalate False Negative*. |
| **`case_iocs`** | Chuẩn hóa thực thể IOC liên kết Case <-> Graph: `id`, `case_id (FK scan_cases CASCADE)`, `entity_type (bank_account\|bank_bin\|domain\|phone\|scam_pattern)`, `entity_key`, `entity_display`, `created_at` | `case_iocs_case_entity_uniq (case_id, entity_type, entity_key)` + `case_iocs_entity_lookup_idx` | `bank_account` & `phone` băm bằng `HMAC-SHA256` 64 hex (`IOC_HMAC_SECRET`, fail-closed ở production) trong `entity_key`; `entity_display` chỉ chứa chuỗi đã mask (vd `VCB · ****7890`). |
| **`fraud_rules`** | Luật phát hiện gian lận: `id`, `name`, `status (draft\|active\|archived)`, `pattern_type (7 loại)`, `pattern_value`, `action (WARN\|COOLING_OFF\|BLOCK)`, `source_case_id (FK SET NULL)`, `backtest_summary (jsonb)`, `approved_by`, `approved_at`, `created_at` | `fraud_rules_status_idx (status)` + `fraud_rules_source_case_idx` | `bank_account_hmac` / `phone_hmac` lưu đúng 64-char hex HMAC; `domain` / `domain_keyword` / `scam_pattern` / `qr_purpose_keyword` / `bank_bin` lưu giá trị chuẩn hóa không chứa PII. |
| **`historical_transactions`** | Tập giao dịch lịch sử cho backtest (`65` mẫu seed: `50` sạch + `15` lừa đảo `5` nhóm): `id`, `tx_ref (unique)`, `is_scam`, `category`, `amount_vnd (bigint)`, `bank_bin`, `account_key_hmac`, `account_display_masked`, `domain`, `raw_signals (jsonb)`, `created_at` | `tx_ref` unique + `historical_tx_is_scam_idx (is_scam)` | Chỉ chứa dữ liệu tổng hợp ẩn danh (`account_key_hmac`, `account_display_masked`, `phoneKeyHmac`, `phoneDisplayMasked`), không có PII thật. |
| **`ops_audit_logs`** | Nhật ký kiểm toán phiên đăng nhập Trung tâm Fraud Ops (`/workspace`): `id (uuid PK)`, `event_type (ops_audit_event_type: login_success\|login_failed\|logout)`, `actor_label`, `ip_hash`, `user_agent`, `success`, `created_at` | `ops_audit_logs_created_idx (created_at)` + `ops_audit_logs_actor_idx (actor_label)` | Không bao giờ lưu IP thô hay passcode: `ip_hash` băm bằng `HMAC-SHA256` (`hashAuditIp`); `user_agent` cắt trần `<= 200` ký tự; ghi fail-open không chặn đăng nhập khi DB lỗi. |

---

## 3. Toàn bộ 12 API endpoint (`src/app/api/**`)

Mọi response nhạy cảm/động đều đặt `export const dynamic = "force-dynamic"` và header `Cache-Control: no-store`. Rate limit ứng dụng dùng sliding window theo IP (`src/lib/core/rate-limit.ts`), kết hợp Vercel Firewall trên production.

| Endpoint | Method | Xác thực | Giới hạn tần suất (theo IP) | Origin Guard (`isTrustedOrigin`) | Mục đích |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`/api/health`** | `GET` | Công khai cho liveness; `?deep=1` ở `production` bắt buộc `x-health-token` khớp `HEALTHCHECK_TOKEN` | Không | N/A | Liveness 0-CU (`idle_skipped`) và DB probe có kiểm soát khi `?deep=1`. |
| **`/api/analyze`** | `POST` | Công khai (validate MIME + magic bytes + `MAX_IMAGE_BASE64_CHARS`, `maxDuration = 60`) | `15 / 60s` | N/A | Đọc luật active từ Postgres, chạy Tầng 1 luật tĩnh (mâu thuẫn đa kênh và hợp nhất Noisy-OR) + uy tín IOC `30` ngày (trần `79`) + bộ truy xuất kịch bản tương tự (`gemini-embedding-001`, timeout `2s`, chạy song song; chỉ làm gợi ý RAG `semanticRagHints` cho Gemini, không vào Monotonic Safety Floor) + Tầng 2 Gemini kèm circuit breaker (luôn `HTTP 200` khi input hợp lệ; `503 SERVICE_MISCONFIGURED` nếu prod thiếu `IOC_HMAC_SECRET`), đo `latencyBreakdown`, lưu `scan_cases` + `case_iocs`. `?stream=1` trả NDJSON 2 dòng (`phase: "tier1"` không chờ embedding/Gemini, rồi `phase: "final"`). |
| **`/api/v1/check`** | `POST` | `x-api-key` khớp `PARTNER_API_KEY` (SHA-256 + `timingSafeEqual`; thiếu biến => `503 PARTNER_API_UNCONFIGURED`), `maxDuration = 60` | `30 / 60s` (áp dụng trước khi kiểm key) | N/A | Partner API không lưu trạng thái: Tầng 1 + luật active (chỉ đọc), tùy chọn Gemini (`includeAi`), nhận diện ví MoMo/ZaloPay; không ghi DB, không nhận ảnh, không gọi bộ truy xuất kịch bản tương tự. Đặc tả: `docs/PARTNER_API.md`. |
| **`/api/cases/[id]/escalate`** | `POST` | Công khai theo `UUID` hợp lệ | `15 / 60s` | N/A | Chuyển ca `open -> escalated` từ Lá chắn Thanh toán (409 nếu đã `resolved`, idempotent nếu đã `escalated`). |
| **`/api/workspace/session`** | `GET`, `POST`, `DELETE` | `GET`: đọc cookie; `POST`: kiểm tra `OPS_ACCESS_CODE` (`label:code` hoặc mã đơn) duyệt toàn bộ bằng SHA-256 + `timingSafeEqual` (fail-closed `503` nếu rỗng/thiếu ở prod; gán `session.sub = entry.label` chống spoofing) | `POST: 15 / 60s` | **`403 INVALID_ORIGIN`** trên `POST` & `DELETE` | Kiểm tra `passcodeRequired`, cấp/xóa cookie `tinpay_ops_session`, ghi audit `ops_audit_logs` + `console.info` + tùy chọn Discord webhook qua `after()`. |
| **`/api/workspace/overview`** | `GET` | `401 UNAUTHORIZED` (`tinpay_ops_session`) | `60 / 60s` | N/A | Trả snapshot hàng đợi ca, bảng rules (sort `approved_at DESC NULLS LAST`), thống kê và dữ liệu `FraudEntityGraphData`. |
| **`/api/workspace/seed`** | `POST` | `401 UNAUTHORIZED` | `10 / 60s` | **`403 INVALID_ORIGIN`** | Nạp idempotent tập dữ liệu seed (`65` giao dịch lịch sử + `3` rule khởi tạo). |
| **`/api/workspace/campaigns/brief`** | `POST` | `401 UNAUTHORIZED` (`maxDuration = 60`) | `10 / 60s` | **`403 INVALID_ORIGIN`** | Nhận `caseIds` (`1–20` UUID), tính dữ kiện chiến dịch phía server (`computeCampaignFacts`), gọi Gemini (`7s`) chỉ để diễn đạt, lọc số lạ/PII từng trường; trả bản tóm tắt dựng từ luật, `HTTP 200`. |
| **`/api/workspace/rules/backtest`** | `POST` | `401 UNAUTHORIZED` (`maxDuration = 60`) | `20 / 60s` | **`403 INVALID_ORIGIN`** | Trích ứng viên rule từ ca `caseId` hoặc rule tùy chỉnh, chạy `runHistoricalBacktest()` và gọi `GEMINI_PRIMARY_MODEL` (timeout `7s`, dự phòng dựng từ luật). |
| **`/api/workspace/rules/approve`** | `POST` | `401 UNAUTHORIZED` | `20 / 60s` | **`403 INVALID_ORIGIN`** | Chặn keyword `< 4` ký tự (`400`), tự chạy lại backtest ở server và chặn khi luật chạm giao dịch sạch (`falsePositives > 0`, `HIGH_FALSE_POSITIVE_GUARD`) trừ khi `confirmHighFalsePositive: true`, upsert rule sang `active` trên Postgres. |
| **`/api/workspace/rules/[id]/archive`** | `POST` | `401 UNAUTHORIZED` + `UUID` | `20 / 60s` | **`403 INVALID_ORIGIN`** | Lưu trữ (`archived`) một rule đang có hiệu lực hoặc nháp. |
| **`/api/workspace/cases/[id]/resolve`** | `POST` | `401 UNAUTHORIZED` + `UUID` | `20 / 60s` | **`403 INVALID_ORIGIN`** | Đánh dấu ca trên Trung tâm Fraud Ops sang `resolved`. |

---

## 4. Bản đồ mã nguồn (`src/` và `public/`)

- **Lõi xử lý & bảo mật (`src/lib/core/`):**
  - `src/lib/core/prompt-guard.ts`: `normalizeForInspection()` (NFKC + strip zero-width/BiDi/control), `sandboxUntrustedInput()`, `detectPromptInjectionAttempts()`, `maskPiiText()` (QR -> `>=20` digits -> CCCD -> SĐT VN -> STK tách space/gạch ngang -> STK liền; giữ tiền & ngày ISO/VN), `extractMaskedPhones()`, `computeIocKey()`.
  - `src/lib/core/vietqr.ts`: Parser EMVCo TLV + `CRC-16/CCITT-FALSE` + bảng BIN NAPAS (`NAPAS_BIN_MAP`), từ chối `DUPLICATE_TLV_TAG`, khóa Tag `54`, gắn `SUSPICIOUS_MERCHANT_NAME_BIDI` ở Tag `59`.
  - `src/lib/core/url-forensics.ts`: Phân tích URL chống SSRF (cấm import `fetch`/`http`/`net`/`dns`), trích URL/bare domain/defanged `[.]`, decode `%2Eapk`/`.xapk`/`.apkm`, bắt `@` spoof, Punycode IDN `xn--`, Levenshtein phân tầng thương hiệu VN & ghép `<brand><co_keyword>`, suffix allowlist chặt, ưu tiên URL non-official chống flood.
  - `src/lib/core/rule-engine.ts`: Đánh giá Tầng 1 luật tĩnh (`< 10ms` CPU), kiểm tra active rules từ DB (short-circuit `BLOCK`/`COOLING_OFF`/`WARN`), tách URL-QR (`!startsWith("000201")`) vs tampered VietQR, lệch tiền Tag `54` có hướng (dung sai `<= 1_000` VND), heuristics tiếng Việt có `\b` (`IMPERSONATION_UTILITY_EVN`, 6 cụm remote-access ở `APK_MALWARE_LURE`), mâu thuẫn đa kênh (`REFUND_LURE_WITH_OUTBOUND_QR`, `INSTITUTION_CLAIM_TO_PERSONAL_QR`), hợp nhất xác suất Noisy-OR (`computeNoisyOrRiskScore()`), và 3 câu hỏi xác minh ngược.
  - `src/lib/core/gemini-analyzer.ts`: Circuit Breaker Tầng 2 (`gemini-3.5-flash-lite` `8.5s` -> `gemini-3.1-flash-lite` `8.0s` -> Tầng 1 dự phòng, `HTTP 200`), Structured Output Zod v4, gate OCR `extracted*` theo `Boolean(input.image)`, *Monotonic Safety Floor* & *Image-Only Fallback Floor* (`WARN 30`).
  - `src/lib/core/backtest.ts`: Replay rule ứng viên trên `historical_transactions` tính `caughtScams`, `newlyCaughtScams`, `falsePositives`, `falsePositiveRate`, `precision`, `recall`.
  - `src/lib/core/entity-graph.ts`: `buildFraudEntityGraph()` dựng đồ thị 3 cột Case ↔ High-Precision Hub IOC (`bank_account`/`phone`/`domain` có `degree >= 2`) ↔ Leaf/Context IOC (`bank_bin`/`scam_pattern`, `isHub = false`) và chạy **BFS Connected Components** xuất `campaigns: FraudCampaignCluster[]` kèm `pivotIoc` không lộ PII.
  - `src/lib/core/rule-proposer.ts`: Trích 1–3 ứng viên (`entityKey` HMAC cho account/phone; `entityDisplay` cho domain/pattern), chấm backtest, gọi Gemini ở vai trò tư vấn (`7s`), ép `recommendedIndex = -1` nếu ca gốc `ALLOW`.
  - `src/lib/core/ops-session.ts` & `src/lib/core/rate-limit.ts`: Ký/xác thực `tinpay_ops_session` HMAC-SHA256, `parseOpsPasscodeEntries()`, `matchOpsPasscode()` (so sánh constant-time toàn bộ `entries`), `hashAuditIp()`, `isAllowedOpsWebhookUrl()` (chỉ chấp nhận Discord, chống SSRF), `sendOpsLoginWebhook()`, `isTrustedOrigin()`, và sliding-window rate limiter.
  - `src/lib/core/rule-safety.ts`: `checkRuleSafety()` + `maxActionForPattern()` chặn rule quá rộng / domain chính thức / pattern chung chung trước khi Approve.
  - `src/lib/core/wallet-qr.ts`: `parseWalletPipeQr()` cho chuỗi QR ví dạng `2|99|<phone>|...` (best-effort, chỉ trích SĐT đã mask, số tiền, ghi chú).
  - `src/lib/core/semantic-matcher.ts`: `matchSemanticScamScript()` (ẩn danh dữ liệu cá nhân → `gemini-embedding-001` `768d` `SEMANTIC_SIMILARITY`, timeout `2s`, fail-open, hỗ trợ `excludeId` leave-one-out), `quantizeL2VectorToInt8()`, `cosineSimilarityInt8()`, `rankSimilarScamScripts()`, `computeSemanticMatchWeight()` (`0` ở cosine `<= SEMANTIC_SIMILARITY_FLOOR = 0.90` → `55` ở `>= SEMANTIC_SIMILARITY_CEILING = 0.97`, hiệu chuẩn trên 29 ca sạch golden + holdout), xuất `compactVector256` cho gom cụm.
  - `src/lib/core/scam-corpus.json`: corpus `version 1`, `45` entry (`25` `EVAL-*` + `20` `HOLD-*`), `768d` int8, `95,271` bytes; sinh bởi `scripts/build-scam-embeddings.ts`, `0` ca `HARD-*` / `IMG-*`.
  - `src/lib/core/analyze-stream-encoder.ts`: `createAnalyzeStreamResponse()` phát NDJSON 2 dòng (`phase: "tier1"` sơ bộ kèm nhãn tín hiệu VI/EN, `phase: "final"`), header `application/x-ndjson` + `no-store`.
  - `src/lib/core/campaign-brief.ts`: `computeCampaignFacts()`, `buildAllowedNumbersForBrief()`, `sanitizeAiCampaignBrief()`, `buildDeterministicCampaignBrief()`, `generateCampaignBrief()` (Gemini `7s`, Zod v4 schema, chống số ảo giác + PII từng trường).
  - `src/lib/core/rule-engine.ts` (uy tín IOC và so khớp ngữ nghĩa): `applyIocReputation()` + `computeIocReputationWeight()` (trần `79`), `applySemanticMatch()` (`SEMANTIC_SCAM_SCRIPT_MATCH`, trần `79`, sàn đơn điệu; chỉ dùng trong `--mode=tier1_embed` của harness, `/api/analyze` không gọi).
  - `src/lib/core/gemini-analyzer.ts` (gợi ý RAG): `AnalyzeCircuitBreakerParams.similarScripts` → `semanticRagHints` trong `<deterministic_tier1_context>` (tối đa 3, snippet đã mask `<= 120` ký tự), quy tắc `SEMANTIC RAG HINTS (ADVISORY ONLY)` trong `SYSTEM_INSTRUCTION`, escape `<` `>` `&` trong JSON ngữ cảnh.
  - `src/lib/core/vietqr.ts` (phần nhận diện ví): nhận diện `walletProvider` `momo` / `zalopay` qua BIN `970454` + `99MM` / `99ZP` / `MOMOW2W`.
  - `src/lib/core/entity-graph.ts` (phần gom cụm ngữ nghĩa): gom ca rủi ro theo `semanticVector256` cosine `>= 0.82` (`SEMANTIC_CLUSTER_THRESHOLD`).
- **Tài nguyên Client & Browser (`src/lib/client/` & `public/`):**
  - `public/wasm/zxing_reader.wasm`: Binary WASM self-hosted giải mã QR local không qua CDN.
  - `src/lib/client/qr-and-image.ts`: Chặn `<= 15MB`, chạy `zxing-wasm` trên ảnh gốc trước khi nén `<canvas>` (`<= 1024x1280`, passthrough `<= 350KB`, trần `<= 600KB`).
  - `src/lib/client/qr-preview.ts`: Parser VietQR thuần trình duyệt (`TextEncoder`) cho Checkout Sandbox.
  - `src/lib/client/analyze-stream.ts`: `scanWithProgressiveStream()` đọc NDJSON `?stream=1`, ghép chunk bị phân mảnh / UTF-8 đa byte, giữ sàn `WARN (30)` cho ca có ảnh trong lúc chờ dòng `final` hoặc khi stream đứt giữa chừng.
  - `src/lib/client/demo-scenarios.ts`: `5` kịch bản demo Việt Nam bấm một lần.
- **Database, Env & Đa ngôn ngữ (`src/lib/db/`, `src/lib/i18n/`, `src/lib/env.ts`):**
  - `src/lib/env.ts`: `getServerEnv()` Zod schema fail-closed cho mọi biến môi trường.
  - `src/lib/db/`: `schema.ts`, `client.ts` (`AppDb`, hai driver `neon-http` và `pg`), `queries.ts`, `seed-data.ts`.
  - `src/lib/i18n/`: `dictionaries.ts`, `index.ts`, `locale-store.ts` (song ngữ `VI | EN`, đồng bộ leaf-key 100%).
- **Giao diện App Router (`src/app/` & `src/components/`):**
  - Trang và khung chung: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx` (`HomeShell`), `src/app/workspace/page.tsx` (`WorkspaceShell`), `src/components/app-header.tsx`.
  - Lá chắn Thanh toán (`/`): `src/components/home-shell.tsx`, `src/components/shield/{input-workbench.tsx, verdict-panel.tsx, safe-checkout-sandbox.tsx, action-card.tsx, types.ts}`. `action-card.tsx` hiển thị checklist hành động theo verdict (không ghi số hotline cụ thể); `verdict-panel.tsx` chứa nút đọc kết quả bằng Web Speech API (`speechSynthesis`); Easy-Read toggle nằm ở `app-header.tsx` (class `html.easy-read` trong `globals.css`).
  - Trung tâm Fraud Ops (`/workspace`): `src/components/workspace-shell.tsx`, `src/components/workspace/{case-queue-panel.tsx, entity-graph-panel.tsx, rule-backtest-panel.tsx, campaign-brief-drawer.tsx, types.ts}`. `entity-graph-panel.tsx` gọi `POST /api/workspace/campaigns/brief` cho cụm chiến dịch; `campaign-brief-drawer.tsx` hiển thị bản brief.
- **Script CLI & Kết quả đánh giá (`scripts/`, `tests/fixtures/`, `docs/eval/`):**
  - `scripts/build-scam-embeddings.ts`: sinh `src/lib/core/scam-corpus.json` từ ca lừa đảo golden + holdout (`npx.cmd tsx --env-file=.env ...`); thiếu `GEMINI_API_KEY` thì ghi stub rỗng.
  - `scripts/eval-golden.ts`: harness `--mode=tier1|tier1_embed|hybrid`, `--dataset=golden|holdout|hard|images|all|all4`, Wilson 95% CI, ma trận 4 mức, `--out` chỉ ghi vào `docs/eval/*.json`.
  - `tests/fixtures/{eval-golden-40.csv, eval-holdout-34.csv, eval-hard-40.csv, images/manifest.csv + IMG-01..20.png}`: `134` ca (`87` lừa đảo + `47` sạch).
  - `docs/eval/{ablation-tier1-all4, ablation-tier1-embed-hard, ablation-hybrid-hard, ablation-hybrid-images}.json`: kết quả đo, tổng hợp tại `docs/EVAL_REPORT.md`.
