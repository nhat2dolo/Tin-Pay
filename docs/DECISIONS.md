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
