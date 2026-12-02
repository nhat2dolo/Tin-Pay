# ARCHITECTURAL DECISIONS (ADR) — MoMo Tech Contest 2026

## ADR-001: Tuân thủ Điều 12 & 28 Thể lệ và Chống Ảo Giác Đa-Model (2026-11-15)
- **Bối cảnh:** Thời gian làm bài chỉ kéo dài 13 ngày (`20/11/2026 10:00` -> `03/12/2026 23:59:59`), yêu cầu sản phẩm thực chạy, duy trì live demo đến `11/12/2026` và minh bạch hóa tài sản có sẵn / công cụ AI.
- **Quyết định:**
  1. Không sử dụng Freebuff hoặc công cụ AI có điều khoản thu thập mã nguồn cho quảng cáo/huấn luyện.
  2. Mọi lát cắt dọc (Vertical Slice) đều phải đi qua kiểm thử tự động và rà soát đối kháng khác họ model (`Gemini 4` <-> `Claude 5.5` / `GPT-OSS 120B`).
  3. Kê khai tức thời mọi boilerplate/thư viện dựng sẵn vào `README.md`.

---

## ADR-002: Kiến Trúc Tổng Thể Sản Phẩm `Tin Pay` (`Phương án A` + 4 Ràng Buộc Production) (`2026-11-22`)

- **Bối cảnh:** Đội gồm `3` thành viên trong đó chỉ có `1` kỹ sư CNTT, còn `11` ngày (`22/11 -> 03/12/2026`) và bắt buộc duy trì bản live demo đến Chung kết (`11/12/2026`). Đã có sẵn tài khoản Vercel, Google AI Studio (`$10/tháng` Cloud credit từ gói Google AI Pro), và gói tài trợ **`3` tài khoản AWS `Kiro Pro+`** (`2,000 credits/tài khoản`).
- **Quyết định Kiến trúc (`Phương án A` — 1 Repo Full-Stack TypeScript):**
  - **Tên sản phẩm:** **`Tin Pay`** (Hỗ trợ song ngữ **`VI | EN`**, mặc định `VI`, chuyển ngôn ngữ bằng từ điển nội bộ tại `src/lib/i18n/` không cài thư viện i18n nặng).
  - **Định vị sản phẩm:** *Dual-Surface Context-Aware Pre-Payment Shield & Fintech Fraud Ops Workspace* — bổ trợ 2 điểm mù của hệ thống cảnh báo danh sách đen/SIMO (*Zero-Day Mule Accounts* & *Off-App Social Engineering Context*):
    1. **Surface 1 (`/`):** Trợ lý tiền-giao-dịch + Màn hình giả lập chuyển tiền an toàn (`Safe Checkout Sandbox`), đọc ảnh chụp chat/bill, giải mã VietQR EMVCo, kiểm tra URL, cảnh báo 4 mức (`ALLOW / WARN / COOLING-OFF 60s / BLOCK`) + 3 câu hỏi xác minh ngược + xuất Forensic Dossier.
    2. **Surface 2 (`/workspace`):** Bàn làm việc cho đội ngũ Fraud Ops (Case Queue đã ẩn danh PII, Fraud Entity Graph dùng `@xyflow/react`, AI Rule Proposal + **Historical Transaction Backtest** + nút **Approve Rule** chặn tức thì sang Surface 1).
  - **Tech Stack chuẩn hóa (`stack-governance.md`):** Next.js (App Router) + TypeScript strict + Tailwind CSS + Zod + `zxing-wasm` + `@xyflow/react` + Drizzle ORM (`@neondatabase/serverless` HTTP driver trên Vercel / `pg` Pool khi chạy Docker Compose Postgres local — giữ **Exit Strategy** 0% lock-in) + `@google/genai` + Vitest.

- **4 Ràng Buộc Kỹ Thuật Bắt Buộc (Locked Constraints):**
  1. **Nén ảnh `< 600KB` sau khi đọc QR nguyên bản (Chống `413` & mờ QR):** Client dùng `zxing-wasm` giải mã chuỗi `rawQrPayload` từ **ảnh gốc chưa nén trước**, sau đó mới nén ảnh bằng `<canvas>` xuống **`< 600KB`** (`maxWidth <= 1280px`) trước khi `POST /api/analyze` (né giới hạn payload `4.5MB` của Vercel). Server kiểm tra `rawQrPayload.length <= 1024` và tự giải mã lại hoàn toàn TLV Tag `38` (`38.00 = A000000727`, `38.01` BIN/STK, `38.02` `QRIBFTTA`/`QRIBFTTC`) + `CRC-16/CCITT-FALSE` (`poly=0x1021`, `init=0xFFFF`) theo Zero-Trust.
  2. **Giải mã QR ưu tiên Client-Side (`zxing-wasm`):** Tránh rủi ro đóng gói file nhị phân `.wasm` trên Vercel Serverless Functions.
  3. **Zero Server-RAM Cache cho Active Rules & Neon Budget Guard:** Không lưu bảng `fraud_rules` vào biến RAM server; mọi lần quét ở Surface 1 truy vấn trực tiếp Neon HTTP (`SELECT ... WHERE status = 'active'`) để vòng lặp *Surface 2 Approve -> Surface 1 Block* đồng bộ 100% giữa mọi serverless instance. Tuyệt đối **không** dùng ping 4 phút (UptimeRobot) tránh đốt vượt trần `100 CU-hours/tháng` của Neon Free Tier; dùng polling có điều kiện (`document.visibilityState === 'visible'`) mỗi `4–5s` trên Surface 2.
  4. **Đảm bảo AI Fallback luôn trả `HTTP 200`:** Khai báo `export const maxDuration = 60` trên mọi route AI kèm `AbortController` timeout `8–9s` cho Gemini Flash (hỗ trợ hạ nhanh sang Flash-Lite cho `429` thoáng qua trước khi cắt về Tier 1 Deterministic Engine với `fallbackMode: "deterministic_tier1"`).

- **Bảo mật AppSec Bắt buộc (Zero-Trust):**
  - Không bao giờ cho backend tự fetch URL người dùng nhập (**Zero-SSRF** — chỉ phân tích tĩnh cấu trúc URL/IDN/typosquatting/IoC).
  - Áp dụng **XML Input Sandboxing** (escape thẻ đóng XML) + Zod strict parsing để chống Prompt Injection trong tin nhắn/ảnh chụp.
  - Tự động **mask PII** (STK, SĐT, CCCD) trước khi ghi DB hoặc hiển thị sang Surface 2.

- **Phương án bị loại & Lý do:**
  - *Tách 2 server Next.js + FastAPI (Python) trên Railway/Render:* Từ chối vì đội chỉ có `1` lập trình viên và thời gian chỉ còn `11` ngày; tăng gấp đôi overhead đồng bộ FE–BE & CORS.
  - *`pyzbar` / `opencv-python-headless`:* Từ chối vì phụ thuộc thư viện hệ thống / phình bundle & OOM.
  - *Render Free + keep-alive / UptimeRobot 4 phút:* Từ chối vì dễ restart bất chợt hoặc làm cháy quota compute Neon.
  - *WebSocket + Redis:* Từ chối vì dễ rớt kết nối qua serverless reverse proxy và thừa hạ tầng.
  - *Dùng tài khoản AWS `$20` cấp tạm làm hạ tầng chính:* Từ chối vì rủi ro thu hồi sau thi và trễ tiến độ (buổi training `25/11` sát deadline). Chỉ tham khảo kiến thức kiến trúc agent hoặc dự phòng phụ nếu dư thời gian sau Feature Freeze (`30/11`).

---

## ADR-003: Các Quyết Định Thực Triển Từ Slice 0.5 Đến Slice 4A-Hardening (`2026-11-30`)

- **Bối cảnh:** Trong quá trình hiện thực hóa các lát cắt từ Slice 0.5 đến Slice 4A-Hardening (chuẩn bị mốc Feature Freeze `30/11/2026`), kiểm thử tích hợp với Neon Serverless, Google Gemini Free Tier, `@xyflow/react@13.0.3`, Zod v4 và rà soát bảo mật/evasion phát hiện nhiều điểm khác biệt thực tế so với giả định ban đầu tại `ADR-002`.
- **Quyết định đồng bộ chuẩn triển khai thực tế:**
  1. **Model AI Runtime & Hiệu chuẩn Timeout Circuit Breaker (`src/lib/core/gemini-analyzer.ts`, `src/lib/core/rule-proposer.ts`):**
     - Surface 1 dùng chuỗi **Flash-Lite hai tầng**: `GEMINI_PRIMARY_MODEL=gemini-3.5-flash-lite` (`PRIMARY_GEMINI_TIMEOUT_MS = 8_500ms`, phân biệt rõ `primary_timeout` / `primary_rate_limited`) -> `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite` (`FALLBACK_GEMINI_TIMEOUT_MS = 8_000ms`, phân biệt `fallback_timeout`) -> Tier 1 Deterministic (`HTTP 200`). Nếu tải ảnh lên (`Boolean(params.image)`) mà AI gián đoạn trên ca `ALLOW`, `buildFallbackOutput()` nâng tối thiểu lên **`WARN (30)`** (*Image-Only Fallback Floor*) kèm giải thích trung thực VI/EN; ca text-only `ALLOW` giữ nguyên `0`.
     - Surface 2 Rule Proposer dùng `GEMINI_PRIMARY_MODEL` (`PROPOSER_GEMINI_TIMEOUT_MS = 7_000ms`), fallback deterministic sạch và trả `recommendedIndex = -1` khi ca gốc là `ALLOW`.
     - *Lý do:* Tối ưu ngân sách Free Tier (`500 RPD` mỗi model Flash-Lite so với trần thấp `20 RPD` của nhánh Flash đầy đủ) và đảm bảo vòng fallback kịp hoàn tất dưới `maxDuration = 60`.
  2. **Client QR-First Tự Chủ WASM & Browser Preview (`src/lib/client/qr-and-image.ts`, `src/lib/client/qr-preview.ts`):**
     - Copy nhị phân `public/wasm/zxing_reader.wasm` (~924KB từ `zxing-wasm@3.1.7`) để self-host hoàn toàn thay vì gọi CDN jsDelivr. Trình duyệt chặn file gốc `> 15MB`, đọc QR trên ảnh gốc trước rồi mới nén `<canvas>` theo trần `MAX_IMAGE_WIDTH = 1024`, `MAX_IMAGE_HEIGHT = 1280` (passthrough `<= 350KB`, không phình ảnh, giới hạn `<= 600KB`).
     - Bổ sung `src/lib/client/qr-preview.ts` thuần trình duyệt dùng `TextEncoder` (không dùng Node `Buffer`) để hiển thị nhanh thông tin VietQR trên Checkout Sandbox. Do VietQR cá nhân thường lược bỏ Tag `59` (Tên người nhận), chuỗi hiển thị đi theo thứ tự ưu tiên: `Tag 59 -> Gemini OCR (strictly gated theo Boolean(input.image)) -> ghi chú tra cứu trực tiếp trên app ngân hàng theo mã BIN NAPAS`.
  3. **Chống Quishing URL-QR, VietQR Parser & Hiệu chỉnh Ngữ Cảnh VN (`src/lib/core/vietqr.ts`, `src/lib/core/url-forensics.ts`, `src/lib/core/rule-engine.ts`, `src/lib/core/prompt-guard.ts`):**
     - Chỉ coi QR là URL-QR (`isUrlQr = true`, bỏ phạt `+45 INVALID_CRC`) khi `!trimmedQr.startsWith("000201")`; payload bắt đầu bằng `000201` mà sai CRC vẫn giữ phạt `INVALID_CRC` đồng thời quét URL nhúng trong chuỗi hoặc Tag `62.08`.
     - `vietqr.ts` từ chối duplicate TLV tags (`DUPLICATE_TLV_TAG`), khóa Tag `54` bằng `/^\d{1,13}(?:\.\d{1,2})?$/` (chặn `1e5`, `0x10`, khoảng trắng), và gắn cảnh báo `SUSPICIOUS_MERCHANT_NAME_BIDI` (`+25` điểm) nếu Tag `59` chứa zero-width/BiDi.
     - `rule-engine.ts` áp dụng lệch số tiền Tag `54` có hướng với dung sai `<= 1_000` VND (`qr > checkout`: `65` nếu `>= 2x` hoặc lệch `>= 500_000`, ngược lại `35`; `qr < checkout`: `25`); dùng biên từ `\b`, thêm `IMPERSONATION_UTILITY_EVN` (`40`), giảm false positive ở các mẫu `APK_MALWARE_LURE`, `IMPERSONATION_POLICE_VNEID`, `FAKE_SHIPPER_FEE`, `FAKE_RECEIPT_FAMILY`.
     - `url-forensics.ts` nâng trọng số `APK_MALWARE_DOWNLOAD` (`85`) và `AT_SYMBOL_CREDENTIAL_DECEPTION` (`80`), hỗ trợ `.xapk`/`.apkm`, `decodeURIComponent` bắt `app%2Eapk`, khử `[.]` + zero-width/BiDi, ưu tiên URL non-official trước khi cắt trần `10` chống allowlist flooding, mở rộng allowlist/brand & `<brand><co_keyword>`, và sửa false positive `gdtech.vn`. `prompt-guard.ts` thu hẹp `VI_VERDICT_OVERRIDE` và mask STK tách nhóm gạch ngang (`1903-1234-5678 -> ****5678`) mà vẫn bảo toàn ngày ISO (`2026-11-24`) và tiền tệ (`5.000.000`).
  4. **Bảo mật Surface 2, CSRF, CSP & Sanitization (`src/lib/core/ops-session.ts`, `src/app/api/**`, `next.config.ts`):**
     - Khóa `401` cả `GET /api/workspace/overview`; `GET /api/workspace/session` trả `passcodeRequired`; `POST /api/workspace/session` xác thực `OPS_ACCESS_CODE` bằng SHA-256 + `timingSafeEqual` (fail-closed `503 OPS_ACCESS_CODE_UNCONFIGURED` ở production nếu thiếu, giữ 1-click ở dev/test khi chưa đặt) và ký cookie `tinpay_ops_session` ưu tiên `OPS_SESSION_SECRET` trước `IOC_HMAC_SECRET`. Toàn bộ mutation `/api/workspace/*` (`POST`/`DELETE`) áp dụng `isTrustedOrigin()` trả `403 INVALID_ORIGIN`.
     - `/api/health` tách liveness 0-CU (`idle_skipped`) khỏi `?deep=1` (khóa `x-health-token` ở production; gỡ nút `/api/health` khỏi Surface 1 hero). `next.config.ts` phát hành `Content-Security-Policy` giữ `'wasm-unsafe-eval'` (`'unsafe-eval'` chỉ bật khi `NODE_ENV !== "production"`).
     - `POST /api/analyze` vẫn lưu `scan_cases` cho cả ca `ALLOW` để giữ chức năng *Escalate False Negative* trên Surface 1, nhưng cắt trần `maskedInputSummary <= 1_500`, cắt `?query`/`#fragment` (`origin + pathname`) trong `evidenceBundle.urls[].rawUrl` trước khi lưu DB, theo dõi `rulesUnavailable`, và trả `503 SERVICE_MISCONFIGURED` khi production thiếu `IOC_HMAC_SECRET`.
  5. **Bố Cục Surface 2 (4 Tầng) & Neon Compute Guard (`src/components/workspace-shell.tsx`, `src/components/workspace/entity-graph-panel.tsx`, `src/lib/db/queries.ts`):**
     - Đưa **Fraud Entity Graph** (`h-[430px]`) full-width ra tầng giữa (`forceColorMode="light"` cho `@xyflow/react@13.0.3`, hướng cạnh `Position.Right` -> `Position.Left`, `fitViewOptions={{ padding: 0.16 }}`, lazy-load qua `next/dynamic({ ssr: false })`).
     - Polling `5s` trên `/workspace` chỉ chạy khi `authenticated && document.visibilityState === "visible" && !isPaused` và tự ngắt sau `10` phút không thao tác; danh sách rules sort theo `approved_at DESC NULLS LAST` để luật vừa duyệt nổi lên đỉnh.

---

## ADR-004: Thuật Toán Noisy-OR, Cross-Modal Contradiction & Weighted BFS Campaign Clustering (Slice 4A.2 — `2026-11-30`)

- **Bối cảnh:** Trước mốc Feature Freeze (`2026-11-30`), ngoài 4 điểm tinh chỉnh độ chính xác (`viettelpost.vn`/`jtexpress.vn`/`vnpt`/`thanhtoan`/`tangqua`/`247` + gỡ `cai app|tai app` khỏi `IMPERSONATION_POLICE_VNEID` + 6 cụm remote-access VN ở `APK_MALWARE_LURE` + giới hạn `the hoi vien` ở `FAKE_SHIPPER_FEE`), cần thay công thức cộng tuyến tính dễ bão hòa ở Tầng 1 và ngăn lỗi coi IOC thô (`bank_bin`/`scam_pattern`) là Fraud Ring Hub trên Surface 2.
- **Quyết định Thuật toán & Telemetry:**
  1. **Weighted Fraud Ring / BFS Campaign Clustering (`src/lib/core/entity-graph.ts` & `src/components/workspace/entity-graph-panel.tsx`):**
     - Phân tầng độ đặc hiệu IOC: chỉ `bank_account`, `phone`, `domain` (`precisionWeight = 1.0`, `isHighPrecision = true`) mới đủ điều kiện làm `Hub IOC` khi `degree >= 2`; `bank_bin` và `scam_pattern` (`precisionWeight = 0.25`) luôn giữ `isHub = false` tại cột Leaf/Context (hai nạn nhân cùng chuyển tới MB Bank không tự cấu thành 1 đường dây lừa đảo).
     - Chạy **BFS Connected Components** trên đồ thị hai phía chỉ gồm ca rủi ro (`verdict !== "ALLOW"`) và cạnh High-Precision IOC để xuất `campaigns: FraudCampaignCluster[]` (yêu cầu `caseCount >= 2`), tự chọn `pivotIoc` có bậc cao nhất trong cụm (ưu tiên `bank_account > domain > phone`) và gắn dải nút 1-click **"Backtest nút trung tâm"** phía trên Entity Graph.
  2. **Cross-Modal Contradiction Engine & Noisy-OR Risk Fusion (`src/lib/core/rule-engine.ts`):**
     - Khi `parsedQr?.isValid`, bổ sung 2 tín hiệu mâu thuẫn đa kênh: `REFUND_LURE_WITH_OUTBOUND_QR` (`weight: 60` — văn bản hứa hoàn tiền/nhận thưởng/giải ngân không kèm từ khóa ứng trước nhưng đính kèm QR có `amountVnd > 0`) và `INSTITUTION_CLAIM_TO_PERSONAL_QR` (`weight: 30` — mạo danh Công an/EVN kèm VietQR cá nhân không có domain chính thức).
     - Hiệu chuẩn `FAKE_SHIPPER_FEE` và `FAKE_RECEIPT_FAMILY` lên `weight = 40` để cặp đôi với `URGENCY_PRESSURE (25)` cho ra đúng `55 COOLING_OFF` dưới công thức `computeNoisyOrRiskScore`: `round(100 * (1 - prod(1 - min(0.99, w_i / 100))))`, áp dụng cho `maxUrlScore`, `qrScore` và các `heuristicSignals`. Giữ Hard Floor cho URL rất nguy hiểm (`maxUrlScore >= 80`) và `activeRules` (`90/65/30`).
  3. **Telemetry 4 Mốc Thời Gian (`src/app/api/analyze/route.ts`, `src/components/shield/types.ts`):**
     - Đo chính xác bằng `performance.now()` và trả thêm `latencyBreakdown: { dbReadMs, tier1Ms, aiMs, dbWriteMs }` trên response `HTTP 200` của `POST /api/analyze` nhằm định lượng hiệu năng Tầng 1 Deterministic (`< 10ms` CPU) tách biệt với độ trễ Neon DB và Gemini API.

---

## ADR-005: Hardening Safety Rails, Phân Loại QR Ví/EMVCo, Mở Rộng 5 Nhóm Lừa Đảo VN & Che Tên Khi Lưu DB (`2026-12-01`)

- **Bối cảnh:** Sau Slice 4B (Branding/OG, Vercel `sin1`, bộ 74 ca Golden + Holdout) và Slice 4B.2 (`ops_audit_logs`, multi-passcode `label:code`, Discord webhook Zero-SSRF), đợt rà soát hardening toàn diện phát hiện 4 lỗ hổng vận hành cần khóa chặt trước hạn nộp: (1) analyst có thể duyệt rule quá rộng (`com.vn`, `"shop"`, `bank_bin` ở mức `BLOCK`) trên tập seed lịch sử nhỏ; (2) QR ví nội bộ (`2|99|...`) hoặc QR phi thanh toán (Wi-Fi/EMVCo không có Tag 38) bị phạt sai `INVALID_CRC`; (3) thiếu bao phủ nhóm OTP/đầu tư/vay cọc/trúng thưởng/thuê TK ngân hàng và biến thể viết lách chèn ký tự/leet (`c.o.n.g a.n`, `kh0an t4m giu`); (4) tên chủ tài khoản/người nhận cần che khi lưu xuống DB cho Surface 2 nhưng vẫn giữ nguyên trên màn hình Surface 1 để người chuyển tiền tự đối chiếu.
- **Quyết định Kiến trúc & Bảo mật:**
  1. **Rule Safety Rails (`src/lib/core/rule-safety.ts`, `src/app/api/workspace/rules/approve/route.ts`, `src/lib/core/rule-proposer.ts`, `src/lib/db/seed-data.ts`):**
     - Áp đặt `checkRuleSafety()` và `maxActionForPattern()` ở phía server trước khi duyệt rule: chặn đuôi tên miền công cộng / domain cha (`RULE_TOO_BROAD`), bảo vệ domain chính thức & domain phổ thông (`OFFICIAL_DOMAIN_PROTECTED`, `KNOWN_BENIGN_VN_DOMAINS`), chặn `domain_keyword` trùng domain sạch (`KEYWORD_MATCHES_OFFICIAL_DOMAIN`), chặn `qr_purpose_keyword` ngắn `< 6` ký tự hoặc chỉ gồm từ giao dịch phổ thông như `"chuyen tien"` (`PATTERN_VALUE_TOO_GENERIC`), chặn `urgency_pressure` làm `scam_pattern` (`SCAM_PATTERN_NOT_ENFORCEABLE`), và khóa trần hành động (`bank_bin <= WARN`, `scam_pattern <= COOLING_OFF` -> `ACTION_TOO_STRICT_FOR_PATTERN`).
     - Mở rộng tập seed từ `35` lên **`65` giao dịch** (`50` sạch đa ngân hàng/domain phổ biến + `15` lừa đảo `5` nhóm) và đổi ngưỡng `HIGH_FALSE_POSITIVE_GUARD` sang `falsePositives > 0` (mọi chạm giao dịch sạch đều yêu cầu analyst xác nhận tường minh).
  2. **Phân loại QR Ví & EMVCo (`src/lib/core/wallet-qr.ts`, `src/lib/core/rule-engine.ts`):**
     - Bổ sung `parseWalletPipeQr()` nhận diện chuỗi deep-link ví cá nhân phân tách `|` (chỉ trích `phone`, `amountVnd`, `note`, tuyệt đối không trả tên/email thô), không phạt `INVALID_CRC`, trích SĐT đã hash/mask vào IOC và giữ kiểm tra `AMOUNT_MISMATCH_QR_VS_CHECKOUT`.
     - Chỉ phạt `+45 INVALID_CRC` khi payload bắt đầu bằng `0002` (EMVCo-like bị sửa) hoặc QR phi thanh toán có chứa prompt injection; EMVCo hợp lệ thiếu Tag `38` gắn `NON_NAPAS_EMVCO_QR` (`weight: 8`); QR phi thanh toán (Wi-Fi/vCard) gắn `NON_PAYMENT_QR_PAYLOAD` (`weight: 15`, vẫn `ALLOW`).
  3. **5 Nhóm Lừa Đảo VN Mới, Khử Ngụy Trang `deobfuscateFolded()` & Floor Nhất Quán AI (`src/lib/core/rule-engine.ts`, `src/lib/core/url-forensics.ts`, `src/lib/core/gemini-analyzer.ts`):**
     - Thêm 5 rule nhóm mới + câu hỏi xác minh ngược song ngữ: `OTP_CREDENTIAL_REQUEST` (`credential_phishing`, có cửa sổ phủ định `hasUnnegatedMatch()` tránh báo nhầm tin nhắn cảnh báo bảo mật OTP), `INVESTMENT_GUARANTEED_RETURN` (`investment_scam`), `LOAN_ADVANCE_FEE` (`loan_fee_scam`), `PRIZE_FEE_SCAM` (`prize_fee_scam`), `MULE_ACCOUNT_RENTAL` (`mule_recruitment`).
     - Chạy thêm biến thể `deobfuscateFolded()` (gỡ dấu phân tách giữa ký tự + thay leet chữ số trong token chữ-số) song song với văn bản gốc để bắt chữ ngụy trang mà không làm hỏng URL/số tiền.
     - Thêm `KNOWN_BENIGN_VN_DOMAINS` (`vnexpress.net`, `baochinhphu.vn`, `thegioididong.com`, ...) và siết khoảng cách Levenshtein `2` chỉ áp dụng cho brand độ dài `>= 10`.
     - Trong `mergeTier1WithAi()`: nếu AI tự mâu thuẫn (`ALLOW` nhưng có `scamCategory`/`manipulationTactics`) hoặc `injectionAttemptDetected === true`, ép sàn tối thiểu `WARN` (chỉ nâng, bảo toàn Monotonic Safety Floor); chỉnh lời giải thích fallback Tầng 1 trung thực khi AI tạm gián đoạn.
  4. **Che Tên Chỉ Trên Bản Lưu DB & Mask Email (`src/lib/core/prompt-guard.ts`, `src/app/api/analyze/route.ts`, `package.json`):**
     - Bổ sung `maskEmail()` (không chạm `user@domain` nằm trong URL userinfo), `looksLikeVndAmount()` (giữ nguyên số tiền VND tròn như `50000000` khỏi mask nhầm thành STK), và `maskPersonName()` (`NGUYEN VAN AN -> N*** V** A*`) áp dụng **riêng cho `persistedEvidenceBundle`** (`vietqr.merchantName` và `aiSummary.extractedRecipientName`) khi lưu DB; response trả cho Surface 1 vẫn giữ tên gốc.
     - Bổ sung devDependency `tsx@^4.21.0` (`MIT`) cùng script `"eval": "tsx scripts/eval-golden.ts"` phục vụ kiểm chứng định lượng Golden/Holdout 74 ca.
