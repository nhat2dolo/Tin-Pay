# CONTEST SPEC INTAKE — Tin Pay (MoMo Tech Contest 2026)

> **Trạng thái:** Đã chốt đề bài, định vị cạnh tranh và kiến trúc hệ thống (`ADR-002`, ngày `2026-11-22`).  
> **Hạn nộp bài:** `03/12/2026 23:59:59` (UTC+7) tại `https://techday.momo.vn` — **Chung kết Top 5:** `11/12/2026`.

---

## 1. Đề Bài Chính Thức & Yêu Cầu Bắt Buộc

- **Chủ đề lớn:** *Imagine the Future Workspace (Human Centered. AI Powered)* — Hãy tưởng tượng AI sẽ thay đổi cách đội ngũ fintech làm việc, và qua đó thay đổi cách con người mua sắm, thanh toán, quản lý tài chính và tự bảo vệ mình trên không gian số, rồi biến ý tưởng đó thành sản phẩm dùng được ngay hôm nay.
- **Phạm vi chủ đề kết hợp (`Tin Pay` đánh trúng cả 3 trụ cột):**
  1. **Chống lừa đảo:** Phát hiện và cảnh báo lừa đảo trực tuyến trước khi mất tiền hoặc lộ thông tin.
  2. **An ninh mạng:** Giải mã, kiểm chứng cấu trúc kỹ thuật mã VietQR EMVCo, URL/Homograph, IoC và chống Prompt Injection.
  3. **Trợ lý AI:** Trợ lý thanh toán an toàn cho người dùng cuối + AI Copilot tự đề xuất & backtest rule cho chuyên viên Fraud Ops.
- **Yêu cầu sản phẩm:**
  - Sản phẩm trực tuyến dùng được ngay qua link web, không phụ thuộc máy local của đội, kèm tài khoản dùng thử nếu cần đăng nhập (Surface 2 cấp nút demo 1-click).
  - AI là thành phần cốt lõi tạo ra giá trị, kết hợp cơ chế Fallback an toàn để luôn chạy mượt khi Ban Giám Khảo trải nghiệm.
- **4 Thành phần Bài Nộp (Điều kiện cần):**
  1. **Sản phẩm (PDF ≤ 1 trang A4):** Link dùng thử trực tuyến + hướng dẫn + tài khoản dùng thử.
  2. **Mã nguồn (`.zip`):** Toàn bộ mã nguồn sạch + `README.md` hướng dẫn chạy và kê khai **Điều 12 & 28** (tài sản có sẵn, thư viện mã nguồn mở, công cụ AI).
  3. **Tài liệu mô tả (Slide PDF ≤ 10 trang):** Nêu rõ vấn đề và giải pháp *(khóa cứng tại thời điểm nộp, không sửa ở Chung kết)*.
  4. **Video giới thiệu (MP4 ≤ 3 phút):** Quay sản phẩm đang chạy thật *(phần vượt quá 3 phút sẽ không được xem)*.

---

## 2. Khung Sản Phẩm Đã Chốt — **`Tin Pay`** (`VI | EN`)

- **Định vị (Differentiation vs. MoMo/SIMO & nTrust):**
  - Giải quyết 2 điểm mù của cảnh báo danh sách đen truyền thống: **(1) Tài khoản rác Zero-Day Mule** *(STK mới chưa bị tố cáo nên SIMO vẫn báo Xanh)* và **(2) Ngữ cảnh ngoài ứng dụng thanh toán (Off-App Context)** *(chat Zalo, bill giả, công văn VNeID giả, link `.apk`, VietQR gài sẵn)*.
  - Kết nối khép kín **Surface 1 (Người dùng cuối)** <-> **Surface 2 (Bàn làm việc Đội ngũ Fintech)** bằng vòng lặp *Phát hiện Zero-Day -> Entity Graph -> AI Đề xuất Rule + Backtest Lịch sử -> Duyệt (Human-in-the-Loop) -> Chặn tức thì trên Surface 1*.
- **Tính năng Core MVP (Bắt buộc xong trước Feature Freeze `30/11`):**
  1. **Surface 1 (`/`) — Pre-Payment Context Shield & Safe Checkout Sandbox:**
     - Quét ảnh chụp màn hình chat/bill/QR (`zxing-wasm` giải mã QR trên ảnh gốc ở client trước khi nén `< 600KB`), dán URL/tin nhắn, mô phỏng bước chuyển tiền VietQR.
     - Tầng 1 Deterministic (`< 50ms`): Parser VietQR EMVCo TLV Tag `38` + kiểm tra `CRC-16/CCITT-FALSE` + tra BIN NAPAS; phân tích URL tĩnh (**Zero-SSRF**); đối chiếu Active Rules truy vấn thẳng Neon HTTP (không RAM cache); XML Prompt-Injection Guard & PII Masking.
     - Tầng 2 Multimodal AI (`@google/genai`, `maxDuration = 60`, timeout `AbortController` `8–9s`, Circuit Breaker fallback trả `HTTP 200`): Chấm điểm thao túng tâm lý, phân mức **`ALLOW / WARN / COOLING-OFF 60s / BLOCK`**, giải thích ngôn ngữ đời thường + **3 câu hỏi kiểm chứng ngược**, xuất Forensic Dossier JSON/PDF, **5 Kịch bản Demo 1-Click**, chuyển đổi ngôn ngữ **`VI | EN`**.
  2. **Surface 2 (`/workspace`) — Fintech Fraud Ops Workspace:**
     - Đăng nhập 1-click tài khoản demo chuyên viên, hàng đợi Zero-Day Cases (đã ẩn danh PII) cập nhật bằng polling có kiểm tra `document.visibilityState === 'visible'` mỗi `4–5s`.
     - **Fraud Entity Graph (`@xyflow/react`):** Liên kết các ca trùng BIN/STK đã mask/Domain/Kịch bản lừa đảo.
     - **AI Rule Proposal + Historical Transaction Backtest + Approve Live:** Đề xuất rule chặn mới -> chạy replay mô phỏng trên tập giao dịch lịch sử *(báo rõ số ca lừa đảo bắt thêm & tỷ lệ False Positive)* -> bấm **Approve** đẩy thẳng vào PostgreSQL để chặn tức thì trên Surface 1.
- **Tính năng Cắt Bỏ / Out-of-Scope (Bảo vệ deadline `03/12`):**
  - Không thực hiện chuyển tiền thật qua ngân hàng/ví MoMo; không làm app mobile Android/iOS; không cài Redis/WebSocket; không train model PyTorch; không tách server Python thứ hai.

---

## 3. Lộ Trình Vertical Slices (11 Ngày: `22/11 -> 03/12/2026`)

| Slice | Mốc thời gian | Lát cắt bàn giao | Tiêu chí kiểm chứng (Verification Gate) |
| :--- | :--- | :--- | :--- |
| **Slice 0** | `22/11 – 23/11` | Khởi tạo Next.js (App Router, TS strict, Tailwind), Drizzle + Neon HTTP + Docker Compose Postgres local, i18n dictionary `VI | EN`, `/api/health`. | `npm.cmd run lint && npx.cmd tsc --noEmit && npm.cmd test && npm.cmd run build` PASS. |
| **Slice 1** | `23/11 – 25/11` | **Lõi Tầng 1 Deterministic + DB Schema & Seed:** `vietqr.ts` (TLV + CRC16 + NAPAS BIN), `url-forensics.ts` (Zero-SSRF), `prompt-guard.ts` (XML sandbox + PII mask), `rule-engine.ts` + Historical Backtest engine + `vitest` test vectors VietQR thật. | `>= 30` unit/integration tests PASS `100%`. |
| **Slice 2** | `26/11 – 27/11` | **Tầng 2 Gemini Multimodal + Surface 1 UI:** Client QR-first + nén `< 600KB`, `/api/analyze` (`maxDuration = 60`, `AbortController 8–9s`, fallback `HTTP 200`), Safe Checkout Sandbox, 5 nút Demo 1-Click, Forensic Dossier, UI `VI | EN`. | Auto test cả chế độ AI live lẫn mock timeout/429 fallback + kiểm tra duyệt giao diện desktop/mobile. |
| **Slice 3** | `28/11 – 30/11` | **Surface 2 Fraud Ops Workspace + Feature Freeze (`30/11`):** `/workspace` Case Queue, `@xyflow/react` Entity Graph, AI Rule Proposal + Historical Backtest preview + Approve đẩy live, chạy **Golden Eval Dataset (`40` mẫu VN)** xuất số liệu thật. | E2E khép kín *Case mới -> Backtest -> Approve Rule -> Quét lại ở Surface 1 bị `BLOCK` ngay lập tức* PASS + chốt bảng metric thật cho Slide. |
| **Slice 4** | `01/12 – 02/12` | **Deploy Vercel Production + Neon + AppSec Audit:** Deploy domain live, gắn Gemini API credit đã claim, rate-limit API, chạy `/security-audit` & `gitleaks`, test rút API key kiểm chứng fallback trên URL live. | Live URL `200 OK` mượt mà; `0` secret leak; 2 thành viên non-tech test thực tế đạt yêu cầu. |
| **Slice 5** | `03/12` *(trước 18:00)* | **Đóng gói & Nộp 4 hạng mục:** PDF HDSD `1` trang A4, mã nguồn `.zip` sạch + kê khai Điều 12 & 28, Slide PDF `<= 10` trang, Video MP4 `<= 3` phút -> nộp tại `techday.momo.vn`. | Đủ 4 file đúng giới hạn trang/thời lượng, mở link live từ trình duyệt ẩn danh chạy hoàn chỉnh. |
