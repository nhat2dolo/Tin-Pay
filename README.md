# Tin Pay — Trợ Lý An Toàn Tiền-Giao-Dịch & Bàn Làm Việc Chống Gian Lận Fintech (`VI | EN`)

> **Dự án dự thi MoMo Tech Contest 2026** (*Imagine the Future Workspace — Human Centered. AI Powered*).  
> **Trạng thái (`03/12/2026`, sau Wave 3 `v2`):** **`181/181`** automated tests PASS qua `12` test files; bộ đánh giá **`134` ca** (4 tập) + ablation 3 tầng (`v1 -> v2`), kết quả đầy đủ tại [docs/EVAL_REPORT.md](docs/EVAL_REPORT.md). Hạn nộp: **`03/12/2026 23:59:59`** (Duy trì live demo đến hết Chung kết **`11/12/2026`**).

---

## 1. Tổng Quan Giải Pháp

- **Tên sản phẩm:** **`Tin Pay`** *(Hỗ trợ song ngữ **`Tiếng Việt | English`**)*.
- **Vấn đề giải quyết:** Các hệ thống cảnh báo thanh toán hiện nay (như danh sách đen / SIMO) hiệu quả với số tài khoản đã từng bị tố cáo, nhưng có 2 điểm mù: **(1) Tài khoản rác Zero-Day Mule** (STK mới chưa có lịch sử tố cáo) và **(2) Ngữ cảnh lừa đảo ngoài app** (tin nhắn Zalo/SMS, bill giả, công văn giả, link `.apk`, mã VietQR/QR ví gài sẵn).
- **Giải pháp Dual-Surface liên thông:**
  - **Surface 1 (`/` — Pre-Payment Context Shield & Safe Checkout Sandbox):** Kiểm tra ảnh chụp chat/bill, giải mã VietQR EMVCo (`CRC-16/CCITT-FALSE` + NAPAS BIN) và QR ví (`parseWalletPipeQr`) qua `zxing-wasm` tự chủ trước khi nén `<= 600KB`, phân tích URL (**Zero-SSRF**), **Cross-Modal Contradiction Engine & Noisy-OR Risk Fusion** (bao phủ `10` nhóm kịch bản VN + khử ngụy trang `deobfuscateFolded`), kết hợp AI Multimodal Circuit Breaker phân tích tâm lý thao túng -> cảnh báo 4 mức (`ALLOW / WARN / COOLING-OFF 60s / BLOCK`) + 3 câu hỏi xác minh ngược + màn hình Safe Checkout Sandbox.
  - **Surface 2 (`/workspace` — Fintech Fraud Ops Workspace):** Xác thực phiên HMAC + `OPS_ACCESS_CODE` (`label:code` constant-time, audit log `ops_audit_logs` + optional Discord webhook Zero-SSRF) + Origin CSRF guard, hàng đợi ca Zero-Day (đã ẩn danh PII kể cả tên người/merchant trước khi lưu DB), **Fraud Entity Graph** (`@xyflow/react`) với **Weighted BFS Fraud Campaign Clustering**, **AI Rule Proposal + Historical Transaction Backtest (`65` giao dịch seed)**, kiểm soát **Rule Safety Rails (`rule-safety.ts`)**, và vòng lặp **Approve Rule -> Chặn tức thì trên Surface 1** (Zero Server-RAM Cache).
- **Năng lực bổ sung ở Wave 1 & Wave 2 (đã có trong mã nguồn):**
  - **IOC Reputation (`applyIocReputation`):** STK/SĐT/domain đã xuất hiện ở ca rủi ro trong `30` ngày gần nhất được cộng điểm Noisy-OR, trần `79` (danh tiếng một mình không bao giờ tạo `BLOCK`).
  - **Semantic Script Matcher (`src/lib/core/semantic-matcher.ts`):** so khớp văn bản (đã mask PII, `>= 25` ký tự) với `src/lib/core/scam-corpus.json` gồm **`45`** kịch bản lừa đảo từ golden + holdout, embedding `gemini-embedding-001` `768d` lượng tử hóa int8 (`95,271` bytes, `0` ca từ tập mù `hard-40`/ảnh). Vector `256d` rút gọn được lưu để gom cụm ngữ nghĩa trên Surface 2 (cosine `>= 0.82`). **Từ `v2`:** chỉ kịch bản có cosine `> 0.90` (ngưỡng hiệu chuẩn trên 29 ca sạch golden + holdout) mới được gửi cho Gemini làm gợi ý RAG (`semanticRagHints`); điểm ngữ nghĩa không còn được cộng vào sàn an toàn Tầng 1.
  - **2-phase NDJSON streaming (`POST /api/analyze?stream=1`):** dòng 1 trả kết quả Tầng 1 sơ bộ mà không chờ embedding/Gemini; dòng 2 trả kết quả cuối. Không có `?stream=1` thì route vẫn trả JSON như cũ.
  - **Surface 1 dễ dùng:** Action Card (`src/components/shield/action-card.tsx`, các bước hành động theo verdict, không ghi số hotline cụ thể), đọc kết quả bằng giọng nói qua Web Speech API (`speechSynthesis` của trình duyệt), và chế độ Easy-Read (cỡ chữ `112.5%`, giãn dòng `1.65`, nút bấm cao tối thiểu `44px`, lưu lựa chọn trong `localStorage`).
  - **Nhận diện QR ví MoMo / ZaloPay (`detectWalletProvider` trong `vietqr.ts`):** BIN `970454` + tiền tố tài khoản `99MM` / `99ZP` hoặc Reference Label `MOMOW2W`; chỉ là gợi ý nhận diện, không chứng minh QR là thật.
  - **AI Campaign Brief (`POST /api/workspace/campaigns/brief`):** bản tóm tắt chiến dịch cho analyst, dữ kiện số tính từ server (`computeCampaignFacts`), Gemini chỉ diễn đạt và bị lọc số lạ/PII từng trường (`sanitizeAiCampaignBrief`); fallback deterministic khi AI lỗi.
  - **Partner API (`POST /api/v1/check`):** API stateless cho đối tác ví/ngân hàng, xác thực `x-api-key`, không ghi DB. Xem [docs/PARTNER_API.md](docs/PARTNER_API.md).
- **Kết quả đánh giá (`docs/EVAL_REPORT.md`, đọc từ `docs/eval/*.json`):** Tier 1 trên `134` ca đạt Precision `59/59` và FPR `0/47` (Wilson 95% `0–7.6%`), Recall `59/87 = 67.8%`. Trên tập khó `hard-40`, Hybrid `v2` (Tier 1 + RAG ngữ nghĩa + Gemini) đạt Recall `27/30 = 90.0%` (Wilson 95% `74.4–96.5%`) so với `13/30` của riêng Tier 1, FPR `0/10`; bản `v1` (gộp điểm embedding vào sàn Tầng 1) từng có FPR `7/10` và đã được sửa. Trên `20` ảnh, Hybrid bắt `12/12` ảnh lừa đảo (kể cả `3/3` ảnh chèn prompt injection) với `2/8` FP do Gemini gián đoạn.
- **URL Live Demo (Duy trì đến hết Chung kết `11/12/2026`):** `https://tin-pay.vercel.app/`
- **Kiến trúc & Tài liệu Kỹ thuật:** Xem [docs/ARCHITECTURE_MAP.md](docs/ARCHITECTURE_MAP.md) (sơ đồ luồng dữ liệu, **`5` bảng PostgreSQL**: `scan_cases`, `case_iocs`, `fraud_rules`, `historical_transactions`, `ops_audit_logs`, và các API endpoints), [docs/DECISIONS.md](docs/DECISIONS.md) (`ADR-001` → `ADR-006`) và [docs/EVAL_REPORT.md](docs/EVAL_REPORT.md). Hạ tầng triển khai: **Vercel Hobby (`sin1`)** + **Neon Serverless PostgreSQL**.

---

## 2. Pre-Existing Assets & Open-Source Disclosure (Điều 12 & 28)

Mã nguồn nghiệp vụ (`src/lib/core/*`, `src/lib/db/*`, `src/app/api/*`, `src/components/*`) được phát triển mới **100%** cho cuộc thi trên nền các thư viện mã nguồn mở và SDK công khai sau:

| Công nghệ / Thành phần | Phiên bản / Nguồn gốc & Giấy phép | Vai trò trong sản phẩm |
| :--- | :--- | :--- |
| **Next.js (`^16.4.6`), React (`^19.3.1`), TypeScript (`^5.9.3`), Tailwind CSS (`^4.3.5`)** | Mã nguồn mở (MIT) | Khung Full-Stack App Router, UI SSR/Client, sinh OG/icon (`next/og`) và kiểm tra kiểu tĩnh nghiêm ngặt. |
| **Zod (`^4.6.7`), Drizzle ORM (`^0.45.4`) & `drizzle-kit` (`^0.31.11`)** | Mã nguồn mở (MIT / Apache-2.0) | Kiểm định schema đầu vào (`error.issues`), sinh JSON Schema cho Gemini và truy vấn/migration PostgreSQL. |
| **`@neondatabase/serverless` (`^1.2.1`), `pg` (`^8.23.1`)** | Mã nguồn mở (MIT) | Driver kép `neon-http` (Vercel serverless) và `pg` Pool (Docker local PostgreSQL), giữ 0% vendor lock-in. |
| **`zxing-wasm` (`^3.1.7`) + binary self-hosted `public/wasm/zxing_reader.wasm`** | Mã nguồn mở (MIT, trích xuất từ `node_modules/zxing-wasm/dist/reader/zxing_reader.wasm`) | Giải mã QR/VietQR cục bộ ngay trên ảnh gốc ở trình duyệt không phụ thuộc CDN ngoài (`CSP 'wasm-unsafe-eval'`). |
| **`@xyflow/react` (`^13.0.2`)** | Mã nguồn mở (MIT) | Trực quan hóa mạng lưới thực thể gian lận (Fraud Entity Graph) trên Surface 2 (`forceColorMode="light"`, lazy-load). |
| **Google GenAI SDK (`@google/genai` `^3.6.1`)** | SDK chính thức (Apache-2.0) | Tích hợp Gemini Multimodal (`gemini-3.5-flash-lite` / `gemini-3.1-flash-lite`) theo cơ chế Circuit Breaker. |
| **`lucide-react` (`^1.78.0`)** | Mã nguồn mở (ISC) | Hệ thống icon giao diện người dùng (Surface 1 & Surface 2). |
| **Logo TinPay (biểu tượng 2 thẻ nghiêng) — `public/brand/tinpay-mark.png` (256×256) & `src/app/icon.png` (64×64, favicon)** | Ảnh gốc JPG do đội cung cấp (`uploaded_media_4_1796297414158.jpg`); bản PNG được cắt bỏ chữ "TinPay", tách nền trắng thành trong suốt (flood-fill từ 4 cạnh + làm mịn biên alpha) và thu nhỏ bằng `System.Drawing` (.NET Framework) chạy inline trên máy cục bộ, không dùng thư viện bên thứ ba | Nhận diện thương hiệu trên header, tab trình duyệt (favicon), Apple icon và ảnh OpenGraph/Twitter (bản vector hóa 2 thẻ trong `apple-icon.tsx` / `opengraph-image.tsx`). |
| **ESLint (`^9.39.5`), `eslint-config-next` (`^16.4.6`), Vitest (`^5.1.1`)** | Mã nguồn mở (MIT) | Kiểm tra tĩnh mã nguồn và chạy bộ test đơn vị/tích hợp (`181` tests, `12` test files). |
| **`tsx` (`^4.21.0`, `devDependencies`)** | Mã nguồn mở (MIT) | Trình chạy TypeScript CLI cho `scripts/eval-golden.ts` (bộ đánh giá `134` ca, `--mode=tier1\|tier1_embed\|hybrid`) và `scripts/build-scam-embeddings.ts` (sinh `scam-corpus.json`). |
| **`src/lib/core/scam-corpus.json` (tài sản dữ liệu tự sinh)** | Sinh bởi `scripts/build-scam-embeddings.ts` từ `45` ca lừa đảo do đội tự soạn trong `eval-golden-40.csv` + `eval-holdout-34.csv`, qua Gemini API `gemini-embedding-001` | Corpus `45` entry `768d` int8 cho Semantic Script Matcher; snippet đã mask PII, không chứa ca nào của tập mù `hard-40` / ảnh. |

### Tài liệu / Repo Công Khai Tham Khảo Kiến Trúc (Không Sao Chép Mã)

Trong giai đoạn khảo sát đặc tả kỹ thuật và thiết kế kiến trúc hệ thống (theo Điều 12 & 28 Thể lệ), tác giả có tham khảo cách tổ chức dữ liệu và luồng nghiệp vụ từ các kho mã công khai trên GitHub dưới đây. **Toàn bộ mã nguồn nghiệp vụ của `Tin Pay` được tự viết mới 100% bằng TypeScript cho bài thi, tuyệt đối không sao chép bất kỳ đoạn mã nào từ các kho tham khảo:**

| Nhóm khảo sát kiến trúc | Repository GitHub | Tình trạng License | Mục đích tham khảo (không sao chép mã) |
| :--- | :--- | :--- | :--- |
| **Đặc tả VietQR EMVCo Tag `38` / `A000000727`** | [`sophie-nguyenthuthuy/data-engineering`](https://github.com/sophie-nguyenthuthuy/data-engineering), [`shinxz12/napas-qr-python`](https://github.com/shinxz12/napas-qr-python), [`hitechcloudvn/vietqr-core-sdk`](https://github.com/hitechcloudvn/vietqr-core-sdk), [`duythien0912/tiemquen`](https://github.com/duythien0912/tiemquen), [`nguyenquocanhz/vietqr-emvco`](https://github.com/nguyenquocanhz/vietqr-emvco) | **Chưa xác minh / Không ghi nhận license (chỉ tham khảo kiến trúc, 0 sao chép mã)** | Đối chiếu thứ tự lồng TLV Tag `38` (`38.00`, `38.01` BIN/STK, `38.02` service code) và kiểm tra checksum CRC-16 chuẩn EMVCo. |
| **Mô hình bảng Rule & Case Fraud Ops** | [`Javeria-Sami/Fraud_Detection_by_Javeria`](https://github.com/Javeria-Sami/Fraud_Detection_by_Javeria), [`reddymohini2006-debug/fraud_detection`](https://github.com/reddymohini2006-debug/fraud_detection) | **Chưa xác minh / Không ghi nhận license (chỉ tham khảo kiến trúc, 0 sao chép mã)** | Tham khảo cách tách bảng rule/alert/case và ý tưởng dry-run rule trước khi kích hoạt. |
| **Đồ thị thực thể & Giao diện điều tra viên** | [`riteshkushwaha7/PaisaTrace`](https://github.com/riteshkushwaha7/PaisaTrace), [`PraveenMudalgeri/v0-financial-forensics-engine`](https://github.com/PraveenMudalgeri/v0-financial-forensics-engine), [`btechsurviver/fraud-detection`](https://github.com/btechsurviver/fraud-detection) | **Chưa xác minh / Không ghi nhận license (chỉ tham khảo kiến trúc, 0 sao chép mã)** | Tham khảo bố cục inspector + đồ thị liên kết thực thể (`@xyflow/react`) trong bảng điều khiển Fraud Ops. |
| **Đồ thị tài chính (Open-Source)** | [`samarthbanodia/finspark`](https://github.com/samarthbanodia/finspark) | **MIT License** | Tham khảo cách biểu diễn node/edge thực thể rủi ro trên giao diện phân tích. |
| **Gemini Structured Output & Input Fencing** | [`NIKHIL-07-CYBER/disputesentry-ai`](https://github.com/NIKHIL-07-CYBER/disputesentry-ai) | **MIT License** | Tham khảo mô hình escape XML delimiter cô lập nội dung người dùng chống prompt injection và human approval gate. |
| **Gemini Vision & Quota Fallback Pattern** | [`sandeepdara-sd/Owedback`](https://github.com/sandeepdara-sd/Owedback), [`sooraj20-dev/Fortis`](https://github.com/sooraj20-dev/Fortis) | **Chưa xác minh / Không ghi nhận license (chỉ tham khảo kiến trúc, 0 sao chép mã)** | Tham khảo mẫu cấu trúc request multimodal có fallback theo hạn mức model. |
| **Bối cảnh bài toán Chống lừa đảo & AML** | [`Suhan-113/FraudGuard`](https://github.com/Suhan-113/FraudGuard), [`srutinadar26/UPI-sentinel`](https://github.com/srutinadar26/UPI-sentinel), [`roshankarthik1411/Scam-Guard-AI`](https://github.com/roshankarthik1411/Scam-Guard-AI), [`jaisurya0726-cyber/FraudShield`](https://github.com/jaisurya0726-cyber/FraudShield), [`jube-home/aml-fraud-transaction-monitoring`](https://github.com/jube-home/aml-fraud-transaction-monitoring) | **Chưa xác minh / Không ghi nhận license (chỉ tham khảo kiến trúc, 0 sao chép mã)** | Khảo sát hiện trạng đề tài AI Fintech / chống gian lận thanh toán trên GitHub ngày `20/11/2026`. |

---

## 3. AI Tools & Models Used (Điều 12 & 28)

| Công cụ / Model | Phạm vi & Mục đích sử dụng |
| :--- | :--- |
| **Google Gemini API (`@google/genai` runtime)** | Chạy trực tiếp trong sản phẩm: `gemini-3.5-flash-lite` (Primary Multimodal, Rule Proposer Advisory, AI Campaign Brief) và `gemini-3.1-flash-lite` (Fallback Circuit Breaker khi Primary lỗi/quá tải/timeout). |
| **Google Gemini Embedding (`gemini-embedding-001`)** | Sinh `768d` embedding cho `scam-corpus.json` (`scripts/build-scam-embeddings.ts`) và cho văn bản đã mask PII ở mỗi lần quét `/api/analyze` (Semantic Script Matcher, timeout `2s`, fail-open). |
| **Antigravity CLI** | Hỗ trợ lập kế hoạch kiến trúc, triển khai theo lát cắt dọc (Vertical Slice), cập nhật tài liệu và tự động hóa kiểm thử. |
| **OpenCode CLI** | Hỗ trợ phân tích mã nguồn, đối chiếu cấu trúc triển khai và duy trì tính liên tục giữa các phiên làm việc. |
| **AWS Kiro IDE** | Hỗ trợ phát triển theo đặc tả (Spec-Driven Development), tinh chỉnh UI và dựng test scaffolding ban đầu. |
| **Kiro CLI (model `claude-opus-5.5`)** | Wave 3 (`03/12/2026`): chạy sinh corpus embedding và 4 bài benchmark ablation, viết `docs/EVAL_REPORT.md` từ JSON đo thật, đồng bộ tài liệu nộp bài. |
| **Cross-Model Adversarial Review (`Gemini` <-> `Claude`)** | Rà soát phản biện độc lập trên `git diff` thô và kết quả test trước khi chốt mỗi lát cắt (phát hiện lỗ hổng bảo mật, evasion và false positive). |

---

## 4. Hướng Dẫn Chạy Cục Bộ, Biến Môi Trường & Kiểm Thử (Local Setup & Verification)

> **Lưu ý môi trường Windows (`Node v24.15.0`):** PowerShell ExecutionPolicy có thể chặn script `.ps1`; luôn dùng hậu tố **`.cmd`** (`npm.cmd`, `npx.cmd`). Tuyệt đối không chạy `drizzle-kit push/migrate` thẳng lên Neon Production nếu chưa duyệt SQL trước (xem `AGENTS.md`).

### Bảng Biến Môi Trường (`.env.example` — không ghi giá trị thật vào Git)

| Biến môi trường | Bắt buộc Production | Mặc định / Mô tả |
| :--- | :--- | :--- |
| `DATABASE_URL` | Có | Chuỗi kết nối PostgreSQL local (`docker compose`) hoặc Neon Serverless (`?sslmode=require`). |
| `DATABASE_DRIVER` | Tùy chọn | `auto` (mặc định: tự chọn `neon-http` cho `*.neon.tech` / `*.neon.build`, `pg` cho local). |
| `GEMINI_API_KEY` | Khuyến nghị | Khóa Google AI Studio cho Tầng 2 Gemini Multimodal; nếu bỏ trống hệ thống tự fallback Tầng 1 (`HTTP 200`). |
| `GEMINI_PRIMARY_MODEL` | Tùy chọn | Mặc định `gemini-3.5-flash-lite`. |
| `GEMINI_FALLBACK_MODEL` | Tùy chọn | Mặc định `gemini-3.1-flash-lite`. |
| `HEALTHCHECK_TOKEN` | Có | Token truyền qua header `x-health-token` để mở khóa `GET /api/health?deep=1` trên production. |
| `IOC_HMAC_SECRET` | **Bắt buộc** | Pepper bí mật `HMAC-SHA256` ẩn danh STK/SĐT trong `case_iocs` & `fraud_rules` (fail-closed `503` nếu thiếu ở prod). |
| `OPS_ACCESS_CODE` | **Bắt buộc** | Passcode đăng nhập `/workspace` trên production (hỗ trợ 1 mã đơn hoặc nhiều cặp `Nhãn:<mat-khau-ngau-nhien-16+-ky-tu>` cách nhau bởi dấu phẩy, vd `TinPay Team:<mat-khau-ngau-nhien-16+-ky-tu>,MoMo Judge:<mat-khau-ngau-nhien-16+-ky-tu>`; không dùng `,`/`:` trong mật khẩu; trống ở prod trả `503`). |
| `OPS_SESSION_SECRET` | Khuyến nghị | Khóa ký cookie `tinpay_ops_session` tách biệt khỏi `IOC_HMAC_SECRET` (fallback sang `IOC_HMAC_SECRET` nếu bỏ trống). |
| `OPS_LOGIN_WEBHOOK_URL` | Tùy chọn | Discord Webhook URL cảnh báo đăng nhập `/workspace` (chỉ nhận `https://discord.com/api/webhooks/...` hoặc `https://discordapp.com/api/webhooks/...`). |
| `PARTNER_API_KEY` | Tùy chọn | Chỉ cần khi mở Partner API `POST /api/v1/check` (header `x-api-key`, chuỗi ngẫu nhiên `>= 32` ký tự). Để trống thì endpoint fail-closed `503 PARTNER_API_UNCONFIGURED`; các tính năng khác không bị ảnh hưởng. |
| `GEMINI_DAILY_CAP` | Tùy chọn | Số nguyên dương `<= 100000`. **Hiện mới được khai báo và validate trong `src/lib/env.ts`** (giá trị sai làm `getServerEnv()` fail-closed); runtime **chưa** có bộ đếm chặn cứng số lời gọi Gemini mỗi ngày. Trần thực tế vẫn là quota của Google AI Studio. |
| `NEXT_PUBLIC_APP_NAME` | Tùy chọn | Tên hiển thị công khai (`Tin Pay`). |
| `NEXT_PUBLIC_SITE_URL` | Tùy chọn | URL canonical cho `metadataBase` / OpenGraph (tự fallback sang `VERCEL_PROJECT_PRODUCTION_URL` -> `VERCEL_URL` -> `http://localhost:3000`). |

### Quy trình Khởi tạo & Kiểm chứng

```powershell
# 1. Cài dependencies
npm.cmd install

# 2. Khởi tạo biến môi trường mẫu & PostgreSQL cục bộ (Docker)
copy .env.example .env
docker compose up -d

# 3. Chạy migration schema 5 bảng trên DB local/dev (đã generate tại drizzle/)
#    (`scan_cases`, `case_iocs`, `fraud_rules`, `historical_transactions`, `ops_audit_logs`)
npx.cmd drizzle-kit migrate

# 4. Chạy dev server, sau đó mở /workspace bấm "Nạp Seed (65 GD + 3 Rule)" (50 sạch + 15 lừa đảo)
npm.cmd run dev

# 5. Kiểm thử tự động, benchmark Tier 1, kiểm tra kiểu, build production & quét lộ bí mật
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd test
npm.cmd run eval -- --mode=tier1 --dataset=all
npm.cmd run build
gitleaks detect --source . -v

# 6. (Tùy chọn, cần GEMINI_API_KEY trong .env) Sinh lại corpus embedding & chạy ablation 3 tầng (134 ca)
#    Chạy tuần tự để không đụng rate-limit Gemini Free Tier; kết quả ghi vào docs/eval/*.json
npx.cmd tsx --env-file=.env scripts/build-scam-embeddings.ts
npx.cmd tsx scripts/eval-golden.ts --mode=tier1 --dataset=all4 --out=docs/eval/ablation-tier1-all4.json
npx.cmd tsx --env-file=.env scripts/eval-golden.ts --mode=tier1_embed --dataset=hard --out=docs/eval/ablation-tier1-embed-hard.json
npx.cmd tsx --env-file=.env scripts/eval-golden.ts --mode=hybrid --dataset=hard --out=docs/eval/ablation-hybrid-hard.json
npx.cmd tsx --env-file=.env scripts/eval-golden.ts --mode=hybrid --dataset=images --out=docs/eval/ablation-hybrid-images.json
```

---

## 5. Giới Hạn Hiện Tại & Quyền Riêng Tư (Nghị Định 13/2023/NĐ-CP)

- **Phạm vi Demo Sandbox:** Màn hình *Safe Checkout Sandbox* trên Surface 1 chỉ mô phỏng cơ chế kiểm tra tiền-giao-dịch, tạm dừng `COOLING-OFF 60s` và `3` câu hỏi xác minh ngược; ứng dụng tuyệt đối không thực hiện giao dịch chuyển tiền thật qua ngân hàng/ví điện tử.
- **Công bố xử lý dữ liệu qua Google Gemini API:** Khi tính năng Tầng 2 hoạt động, **ảnh đã nén (`<= 600KB`) và nội dung người dùng nhập trên Surface 1 được gửi tới Google Gemini API để phân tích ngữ cảnh**; hệ thống **không bao giờ lưu ảnh gốc** xuống cơ sở dữ liệu hay object storage. Ảnh chụp tải lên được giải mã QR cục bộ ngay tại trình duyệt bằng `public/wasm/zxing_reader.wasm` trước khi nén. Văn bản dài `>= 25` ký tự còn được gửi tới `gemini-embedding-001` **sau khi đã mask PII** (`maskPiiText`) để so khớp kịch bản lừa đảo; về phía embedding, DB chỉ lưu vector `256d` int8 rút gọn (`evidence_bundle.semanticVector256`) để gom cụm, không lưu vector `768d` đầy đủ.
- **Giới hạn độ chính xác đã đo (xem [docs/EVAL_REPORT.md](docs/EVAL_REPORT.md)):** Ngưỡng ngữ nghĩa `SEMANTIC_SIMILARITY_FLOOR = 0.90` chỉ cao hơn cosine lớn nhất của 29 ca sạch dev (`0.8978`) một khoảng `0.0022`. Khi cả 2 model Gemini lỗi, gợi ý ngữ nghĩa không còn tác dụng và kết quả chỉ dựa trên Tầng 1 + IOC Reputation. Độ khớp đúng 4 mức chỉ đạt `45.0%` (hard `v2`) và `40.0%` (ảnh). `hard-40` không còn mù tuyệt đối ở `v2` vì quyết định đổi kiến trúc dựa trên kết quả `v1`. Toàn bộ `134` ca là dữ liệu tổng hợp do đội tự soạn, không phải log giao dịch thật.
- **`GEMINI_DAILY_CAP` chưa được cưỡng chế:** biến này mới được validate trong `src/lib/env.ts`; runtime chưa đếm và chặn số lời gọi Gemini mỗi ngày.
- **Rate Limiting trên Serverless:** Bộ giới hạn tần suất trong mã nguồn (`src/lib/core/rate-limit.ts`) chạy theo từng serverless instance để bảo vệ nhẹ cho Neon & Gemini; trên môi trường production cần bật thêm **Vercel Firewall Dashboard Rate Limiting** để chặn tập trung đa-instance (theo đúng nguyên tắc không phình hạ tầng Redis/Upstash).
- **Bảo vệ Dữ liệu Cá nhân trước khi lưu DB (NĐ 13/2023/NĐ-CP):**
  - Trước khi ghi `scan_cases`, `case_iocs` và `ops_audit_logs`, `prompt-guard.ts` và `ops-session.ts` tự động ẩn danh CCCD (`********1234`), SĐT VN (`091****678`), email (`a***@domain`), STK ngân hàng liền/tách khoảng trắng/dấu gạch ngang (`****5678`, bảo toàn số tiền VND tròn), chuỗi VietQR thô, tên người/merchant trên bản lưu DB (`maskPersonName`: `NGUYEN VAN AN -> N*** V** A*`, trong khi response Surface 1 giữ tên đầy đủ để người chuyển tiền tự đối chiếu), băm IP bằng `HMAC-SHA256` (`hashAuditIp`), băm định danh IOC bằng `HMAC-SHA256`, cắt trần `masked_input_summary <= 1_500` ký tự, đồng thời cắt `?query` / `#fragment` khỏi URL (`origin + pathname`).
