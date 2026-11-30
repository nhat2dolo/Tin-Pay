# Tin Pay — Trợ Lý An Toàn Tiền-Giao-Dịch & Bàn Làm Việc Chống Gian Lận Fintech (`VI | EN`)

> **Dự án dự thi MoMo Tech Contest 2026** (*Imagine the Future Workspace — Human Centered. AI Powered*).  
> **Trạng thái:** Đã hoàn tất Slice 0 → Slice 4A.2 (`92/92` automated tests PASS); đang hoàn thiện Slice 4B (Golden Eval & Live Deploy). Hạn nộp: **`03/12/2026 23:59:59`** (Duy trì live demo tối thiểu đến hết Chung kết **`11/12/2026`**).

---

## 1. Tổng Quan Giải Pháp

- **Tên sản phẩm:** **`Tin Pay`** *(Hỗ trợ song ngữ **`Tiếng Việt | English`**)*.
- **Vấn đề giải quyết:** Các hệ thống cảnh báo thanh toán hiện nay (như danh sách đen / SIMO) hiệu quả với số tài khoản đã từng bị tố cáo, nhưng có 2 điểm mù: **(1) Tài khoản rác Zero-Day Mule** (STK mới chưa có lịch sử tố cáo) và **(2) Ngữ cảnh lừa đảo ngoài app** (tin nhắn Zalo/SMS, bill giả, công văn giả, link `.apk`, mã VietQR gài sẵn).
- **Giải pháp Dual-Surface liên thông:**
  - **Surface 1 (`/` — Pre-Payment Context Shield & Safe Checkout Sandbox):** Kiểm tra ảnh chụp chat/bill, giải mã VietQR EMVCo (`CRC-16/CCITT-FALSE` + NAPAS BIN) qua `zxing-wasm` tự chủ trước khi nén `< 600KB`, phân tích URL (**Zero-SSRF**), **Cross-Modal Contradiction Engine & Noisy-OR Risk Fusion**, kết hợp AI Multimodal Circuit Breaker phân tích tâm lý thao túng -> cảnh báo 4 mức (`ALLOW / WARN / COOLING-OFF 60s / BLOCK`) + 3 câu hỏi xác minh ngược + màn hình Safe Checkout Sandbox.
  - **Surface 2 (`/workspace` — Fintech Fraud Ops Workspace):** Xác thực phiên HMAC + `OPS_ACCESS_CODE` + Origin CSRF guard, hàng đợi ca Zero-Day (đã ẩn danh PII), **Fraud Entity Graph** (`@xyflow/react`) với **Weighted BFS Fraud Campaign Clustering**, **AI Rule Proposal + Historical Transaction Backtest**, và vòng lặp **Approve Rule -> Chặn tức thì trên Surface 1** (Zero Server-RAM Cache).
- **URL Live Demo (Duy trì tối thiểu đến hết Chung kết `11/12/2026`):** `[Cập nhật sau Slice 4B Deploy trên Vercel]`
- **Kiến trúc & Tài liệu Kỹ thuật:** Xem [docs/ARCHITECTURE_MAP.md](docs/ARCHITECTURE_MAP.md) (sơ đồ luồng dữ liệu, 4 bảng PostgreSQL, 10 API endpoints) và [docs/DECISIONS.md](docs/DECISIONS.md) (`ADR-001`, `ADR-002`, `ADR-003`, `ADR-004`). Deploy mục tiêu: **Vercel Hobby** + **Neon Serverless PostgreSQL**.

---

## 2. Pre-Existing Assets & Open-Source Disclosure (Điều 12 & 28)

Mã nguồn nghiệp vụ (`src/lib/core/*`, `src/lib/db/*`, `src/app/api/*`, `src/components/*`) được phát triển mới 100% cho cuộc thi trên nền các thư viện mã nguồn mở và SDK công khai sau:

| Công nghệ / Thành phần | Phiên bản / Nguồn gốc & Giấy phép | Vai trò trong sản phẩm |
| :--- | :--- | :--- |
| **Next.js (`^16.4.6`), React (`^19.3.1`), TypeScript (`^5.9.3`), Tailwind CSS (`^4.3.5`)** | Mã nguồn mở (MIT) | Khung Full-Stack App Router, UI SSR/Client và kiểm tra kiểu tĩnh nghiêm ngặt. |
| **Zod (`^4.6.7`), Drizzle ORM (`^0.45.4`) & `drizzle-kit` (`^0.31.11`)** | Mã nguồn mở (MIT / Apache-2.0) | Kiểm định schema đầu vào (`error.issues`), sinh JSON Schema cho Gemini và truy vấn/migration PostgreSQL. |
| **`@neondatabase/serverless` (`^1.2.1`), `pg` (`^8.23.1`)** | Mã nguồn mở (MIT) | Driver kép `neon-http` (Vercel serverless) và `pg` Pool (Docker local PostgreSQL), giữ 0% vendor lock-in. |
| **`zxing-wasm` (`^3.1.7`) + binary self-hosted `public/wasm/zxing_reader.wasm`** | Mã nguồn mở (MIT, trích xuất từ `node_modules/zxing-wasm/dist/reader/zxing_reader.wasm`) | Giải mã QR/VietQR cục bộ ngay trên ảnh gốc ở trình duyệt không phụ thuộc CDN ngoài (`CSP 'wasm-unsafe-eval'`). |
| **`@xyflow/react` (`^13.0.2`)** | Mã nguồn mở (MIT) | Trực quan hóa mạng lưới thực thể gian lận (Fraud Entity Graph) trên Surface 2 (`forceColorMode="light"`, lazy-load). |
| **Google GenAI SDK (`@google/genai` `^3.6.1`)** | SDK chính thức (Apache-2.0) | Tích hợp Gemini Multimodal (`gemini-3.5-flash-lite` / `gemini-3.1-flash-lite`) theo cơ chế Circuit Breaker. |
| **`lucide-react` (`^1.78.0`)** | Mã nguồn mở (ISC) | Hệ thống icon giao diện người dùng (Surface 1 & Surface 2). |
| **ESLint (`^9.39.5`), `eslint-config-next` (`^16.4.6`), Vitest (`^5.1.1`)** | Mã nguồn mở (MIT) | Kiểm tra tĩnh mã nguồn và chạy bộ test đơn vị/tích hợp (`92` tests). |

---

## 3. AI Tools & Models Used (Điều 12 & 28)

| Công cụ / Model | Phạm vi & Mục đích sử dụng |
| :--- | :--- |
| **Google Gemini API (`@google/genai` runtime)** | Chạy trực tiếp trong sản phẩm: `gemini-3.5-flash-lite` (Primary Multimodal & Rule Proposer Advisory) và `gemini-3.1-flash-lite` (Fallback Circuit Breaker khi Primary lỗi/quá tải/timeout). |
| **Antigravity CLI** | Hỗ trợ lập kế hoạch kiến trúc, triển khai theo lát cắt dọc (Vertical Slice), cập nhật tài liệu và tự động hóa kiểm thử. |
| **OpenCode CLI** | Hỗ trợ phân tích mã nguồn, đối chiếu cấu trúc triển khai và duy trì tính liên tục giữa các phiên làm việc. |
| **AWS Kiro IDE** | Hỗ trợ phát triển theo đặc tả (Spec-Driven Development), tinh chỉnh UI và dựng test scaffolding ban đầu. |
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
| `OPS_ACCESS_CODE` | **Bắt buộc** | Passcode đăng nhập `/workspace` trên production (hỗ trợ 1 mã đơn hoặc nhiều mã `label:code` cách nhau bởi `,`, vd `TinPay Team:TeamPass!,MoMo Judge:MoMoJudge2026!`; không dùng `,`/`:` trong mật khẩu; trống ở prod trả `503`). |
| `OPS_SESSION_SECRET` | Khuyến nghị | Khóa ký cookie `tinpay_ops_session` tách biệt khỏi `IOC_HMAC_SECRET` (fallback sang `IOC_HMAC_SECRET` nếu bỏ trống). |
| `OPS_LOGIN_WEBHOOK_URL` | Tùy chọn | Discord Webhook URL cảnh báo đăng nhập `/workspace` (chỉ nhận `https://discord.com/api/webhooks/...` hoặc `https://discordapp.com/api/webhooks/...`). |
| `NEXT_PUBLIC_APP_NAME` | Tùy chọn | Tên hiển thị công khai (`Tin Pay`). |
| `NEXT_PUBLIC_SITE_URL` | Tùy chọn | URL canonical cho `metadataBase` / OpenGraph (tự fallback sang `VERCEL_PROJECT_PRODUCTION_URL` -> `VERCEL_URL` -> `http://localhost:3000`). |

### Quy trình Khởi tạo & Kiểm chứng

```powershell
# 1. Cài dependencies
npm.cmd install

# 2. Khởi tạo biến môi trường mẫu & PostgreSQL cục bộ (Docker)
copy .env.example .env
docker compose up -d

# 3. Chạy migration schema 4 bảng trên DB local/dev (đã generate tại drizzle/)
npx.cmd drizzle-kit migrate

# 4. Chạy dev server, sau đó mở /workspace bấm "Nạp Seed (35 GD + 3 Rule)"
npm.cmd run dev

# 5. Kiểm thử tự động, benchmark 74 ca (Tier 1), kiểm tra kiểu, build production & quét lộ bí mật
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd test
.\node_modules\.bin\tsx.cmd scripts/eval-golden.ts --mode=tier1 --dataset=all
npm.cmd run build
gitleaks detect --source . -v
```

---

## 5. Giới Hạn Hiện Tại & Quyền Riêng Tư (Nghị Định 13/2023/NĐ-CP)

- **Phạm vi Demo Sandbox:** Màn hình *Safe Checkout Sandbox* trên Surface 1 chỉ mô phỏng cơ chế kiểm tra tiền-giao-dịch, tạm dừng `COOLING-OFF 60s` và `3` câu hỏi xác minh ngược; ứng dụng tuyệt đối không thực hiện giao dịch chuyển tiền thật qua ngân hàng/ví điện tử.
- **Rate Limiting trên Serverless:** Bộ giới hạn tần suất trong mã nguồn (`src/lib/core/rate-limit.ts`) chạy theo từng serverless instance để bảo vệ nhẹ cho Neon & Gemini; trên môi trường production cần bật thêm **Vercel Firewall Dashboard Rate Limiting** để chặn tập trung đa-instance (theo đúng nguyên tắc không phình hạ tầng Redis/Upstash).
- **Bảo vệ Dữ liệu Cá nhân (NĐ 13/2023/NĐ-CP):**
  - Ảnh chụp màn hình người dùng tải lên được giải mã QR ngay tại trình duyệt bằng `public/wasm/zxing_reader.wasm`, chỉ gửi bản nén `<= 600KB` lên bộ nhớ tạm server khi phân tích Gemini và **không bao giờ lưu ảnh gốc** xuống cơ sở dữ liệu hay object storage.
  - Trước khi ghi `scan_cases` và `case_iocs`, `prompt-guard.ts` tự động ẩn danh CCCD (`********1234`), SĐT VN (`091****678`), STK ngân hàng liền/tách khoảng trắng/dấu gạch ngang (`****5678`) và chuỗi VietQR thô, băm định danh IOC bằng `HMAC-SHA256`, cắt trần `masked_input_summary <= 1_500` ký tự, đồng thời cắt `?query` / `#fragment` khỏi URL (`origin + pathname`) để tránh lưu nhầm token/PII trên tham số liên kết.

