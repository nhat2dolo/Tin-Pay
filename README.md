# Tin Pay — Trợ Lý An Toàn Tiền-Giao-Dịch & Bàn Làm Việc Chống Gian Lận Fintech (`VI | EN`)

> **Dự án dự thi MoMo Tech Contest 2026** (*Imagine the Future Workspace — Human Centered. AI Powered*).  
> **Trạng thái:** Đang làm**. Hạn nộp: **`03/12/2026 23:59:59`**.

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

## 2. Nền tảng công nghệ & Thành phần mã nguồn mở (Technology Stack & Open-Source Components)

| Công nghệ / Thành phần | Nguồn gốc & Giấy phép | Vai trò trong sản phẩm |
| :--- | :--- | :--- |
| **Next.js, React, TypeScript, Tailwind CSS** | Mã nguồn mở (MIT / Apache-2.0) | Nền tảng phát triển ứng dụng Full-Stack, quản lý giao diện và các API với Next.js App Router. |
| **Zod, Drizzle ORM** | Mã nguồn mở (MIT / Apache-2.0) | Kiểm định dữ liệu đầu vào theo schema và quản lý truy vấn cơ sở dữ liệu có cấu trúc. |
| **Neon Serverless Driver (`@neondatabase/serverless`), `pg`** | Mã nguồn mở (MIT) | Kết nối và tương tác với PostgreSQL trong môi trường Serverless. |
| **zxing-wasm** | Mã nguồn mở (MIT) | Giải mã QR Code và VietQR trực tiếp trên trình duyệt, ưu tiên xử lý dữ liệu hình ảnh phía Client. |
| **@xyflow/react (React Flow)** | Mã nguồn mở (MIT) | Trực quan hóa mạng lưới liên kết giữa các thực thể có dấu hiệu lừa đảo (Fraud Entity Graph) trên Surface 2. |
| **Google GenAI SDK (`@google/genai`)** | SDK chính thức (Apache-2.0) | Tích hợp năng lực phân tích đa phương thức từ Google Gemini vào hệ thống. |
| **lucide-react** | Mã nguồn mở (ISC) | Cung cấp hệ thống biểu tượng giao diện người dùng. |
| **ESLint, eslint-config-next** | Mã nguồn mở (MIT) | Kiểm tra tĩnh và duy trì chất lượng mã nguồn. |
| **Vitest** | Mã nguồn mở (MIT) | Kiểm thử đơn vị, tích hợp và các kịch bản bảo đảm tính chính xác, an toàn của hệ thống.</text>

---

## 3. AI Tools & Models Used

| Công cụ / Nền tảng | Mục đích sử dụng |
| :--- | :--- |
| **AWS Kiro IDE** | Hỗ trợ phát triển phần mềm theo đặc tả (Spec-Driven Development), tinh chỉnh giao diện và xây dựng kiểm thử. |
| **OpenCode CLI** | Công cụ hỗ trợ phân tích mã nguồn, đối chiếu triển khai và hỗ trợ phát triển trong quá trình xây dựng sản phẩm. |
| **Google Gemini API (`@google/genai`)** | Thành phần AI tích hợp trực tiếp vào Tin Pay, thực hiện phân tích đa phương thức, đánh giá ngữ cảnh có dấu hiệu lừa đảo và đề xuất quy tắc cảnh báo (Detection Rules). |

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
