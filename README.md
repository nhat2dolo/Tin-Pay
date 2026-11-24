# Tin Pay — Trợ Lý An Toàn Tiền-Giao-Dịch & Bàn Làm Việc Chống Gian Lận Fintech (`VI | EN`)

> **Dự án dự thi MoMo Tech Contest 2026** (*Imagine the Future Workspace — Human Centered. AI Powered*).  
> **Trạng thái:** Hoàn tất **Slice 0** (Walking Skeleton PASS) — Sẵn sàng triển khai **Slice 1**. Hạn nộp: **`03/12/2026 23:59:59`**.

---

## 1. Tổng Quan Giải Pháp

- **Tên sản phẩm:** **`Tin Pay`** *(Hỗ trợ song ngữ **`Tiếng Việt | English`**)*.
- **Vấn đề giải quyết:** Các hệ thống cảnh báo thanh toán hiện nay (như danh sách đen / SIMO) hiệu quả với số tài khoản đã từng bị tố cáo, nhưng có 2 điểm mù: **(1) Tài khoản rác Zero-Day Mule** (STK mới chưa có lịch sử tố cáo) và **(2) Ngữ cảnh lừa đảo ngoài app** (tin nhắn Zalo/SMS, bill giả, công văn giả, link `.apk`, mã VietQR gài sẵn).
- **Giải pháp Dual-Surface liên thông:**
  - **Surface 1 (`/` — Pre-Payment Context Shield & Safe Checkout Sandbox):** Kiểm tra ảnh chụp chat/bill, giải mã VietQR EMVCo (`CRC-16/CCITT-FALSE` + NAPAS BIN), phân tích URL (**Zero-SSRF**), kết hợp AI Multimodal phân tích tâm lý thao túng -> cảnh báo 4 mức (`ALLOW / WARN / COOLING-OFF 60s / BLOCK`) + 3 câu hỏi xác minh ngược + xuất Forensic Dossier.
  - **Surface 2 (`/workspace` — Fintech Fraud Ops Workspace):** Hàng đợi ca Zero-Day (đã ẩn danh PII), **Fraud Entity Graph** (`@xyflow/react`), **AI Rule Proposal + Historical Transaction Backtest**, và vòng lặp **Approve Rule -> Chặn tức thì trên Surface 1**.
- **URL Live Demo (Duy trì tối thiểu đến hết Chung kết `11/12/2026`):** `[Cập nhật sau Slice 4 trên Vercel]`
- **Kiến trúc kỹ thuật (`ADR-002`):** Full-Stack TypeScript monorepo (`Next.js App Router + Tailwind CSS + Zod + zxing-wasm + @xyflow/react + Drizzle ORM + @neondatabase/serverless + @google/genai + Vitest`) deploy trên **Vercel Hobby** + **Neon Serverless PostgreSQL**.

---

## 2. Kê Khai Tài Sản Có Sẵn — Pre-Existing Assets Disclosure (Tuân thủ Điều 12 & 28 Thể Lệ)

*Theo quy định của Ban Tổ Chức MoMo Tech Contest 2026, mã nguồn nghiệp vụ của `Tin Pay` được tự xây dựng mới 100% trong thời gian cuộc thi; dưới đây là danh mục toàn bộ tài nguyên mẫu quản lý dự án và các thư viện mã nguồn mở chuẩn được sử dụng:*

| Hạng mục / Tài nguyên | Nguồn gốc & Giấy phép | Phạm vi sử dụng trong dự án |
| :--- | :--- | :--- |
| Bộ khung quy chuẩn tài liệu SDLC (`AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/HANDOFF.md`, `docs/DECISIONS.md`) | Tự thiết lập trước cuộc thi (`15/11/2026`) | Quản lý trạng thái phiên làm việc và kỷ luật kiểm thử (không chứa mã nghiệp vụ sản phẩm). |
| **Next.js**, **React**, **TypeScript**, **Tailwind CSS** | Mã nguồn mở (`MIT` / `Apache-2.0`) | Framework web Full-Stack (App Router + API Routes) và hệ thống giao diện `VI | EN`. |
| **Zod**, **Drizzle ORM**, **`@neondatabase/serverless`**, **`pg`** | Mã nguồn mở (`MIT` / `Apache-2.0`) | Xác thực schema dữ liệu (Fail-Closed) và truy vấn PostgreSQL không giữ cache trạng thái trên Serverless. |
| **`zxing-wasm`** | Mã nguồn mở (`MIT`) | Giải mã mã QR/VietQR trên ảnh người dùng tải lên ưu tiên trực tiếp tại trình duyệt (client-side). |
| **`@xyflow/react` (React Flow)** | Mã nguồn mở (`MIT`) | Hiển thị biểu đồ mạng lưới liên kết thực thể lừa đảo (Fraud Entity Graph) trên Surface 2. |
| **`@google/genai`** | SDK chính thức (`Apache-2.0`) | Gọi API Google Gemini Flash phân tích đa phương thức kèm `AbortController` timeout & Fallback Tầng 1. |
| **`lucide-react`** | Mã nguồn mở (`ISC`) | Bộ biểu tượng giao diện cho Surface 1 và Surface 2. |
| **ESLint & `eslint-config-next`** | Mã nguồn mở (`MIT`) | Công cụ kiểm tra tĩnh chất lượng mã nguồn Next.js/TypeScript. |
| **Vitest** | Mã nguồn mở (`MIT`) | Bộ kiểm thử tự động đơn vị, tích hợp, test vector VietQR EMVCo và kịch bản chống Prompt Injection. |

---

## 3. Kê Khai Công Cụ AI Hỗ Trợ — AI Tools & Models Used (Tuân thủ Điều 12 & 28 Thể Lệ)

| Công cụ AI | Mô hình sử dụng | Mục đích hỗ trợ |
| :--- | :--- | :--- |
| **Google Antigravity CLI (`agy`)** | `Orchestrator (Neon)` (`Gemini 4 Neon` / `Gemini 4 Hydrogen`), `Claude Sonnet/Opus 5.5` | Lập kế hoạch kiến trúc, triển khai mã nguồn theo Vertical Slice, viết unit test và rà soát bảo mật AppSec. |
| **AWS Kiro IDE (`Kiro Pro+`)** | Tài khoản tài trợ của BTC (Top 200 đội sớm) | Hỗ trợ phát triển theo đặc tả (Spec-Driven) và dự phòng tinh chỉnh UI/test. |
| **OpenCode CLI** | `opencode/glm-5.3-flash-free`, `opencode/deepseek-v4.1-flash-free` | Công cụ dự phòng đọc `AGENTS.md` và đối chiếu code khi hết hạn mức phiên. |
| **Google Gemini API (`@google/genai`)** | Gemini Flash (Vision & Structured Output) | Thành phần AI lõi chạy trực tiếp trong ứng dụng `Tin Pay` để phân tích ngữ cảnh lừa đảo & đề xuất Rule. |

---

## 4. Hướng Dẫn Chạy Cục Bộ & Kiểm Thử (Local Setup & Verification)

> **Lưu ý môi trường Windows (`Node v24.15.0`):** PowerShell có thể chặn script `.ps1`; dùng hậu tố **`.cmd`** (`npm.cmd`, `npx.cmd`).

```powershell
# 1. Cài dependencies (từ Slice 0 trở đi)
npm.cmd install

# 2. Khởi tạo PostgreSQL cục bộ & biến môi trường mẫu
copy .env.example .env
docker compose up -d

# 3. Kiểm thử tự động, kiểm tra kiểu & build
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd test
npm.cmd run build
```
