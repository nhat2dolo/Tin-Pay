# Phạm vi đề bài — Tin Pay (MoMo Tech Contest 2026)

> **Hạn nộp bài:** `03/12/2026 23:59:59` (UTC+7) tại `https://techday.momo.vn`. **Chung kết Top 5:** `11/12/2026`.

---

## 1. Đề bài chính thức và yêu cầu bắt buộc

- **Chủ đề lớn:** *Imagine the Future Workspace (Human Centered. AI Powered)*. Hãy tưởng tượng AI sẽ thay đổi cách đội ngũ fintech làm việc, và qua đó thay đổi cách con người mua sắm, thanh toán, quản lý tài chính và tự bảo vệ mình trên không gian số, rồi biến ý tưởng đó thành sản phẩm dùng được ngay hôm nay.
- **Ba trụ cột Tin Pay hướng tới:**
  1. **Chống lừa đảo:** phát hiện và cảnh báo lừa đảo trực tuyến trước khi người dùng mất tiền hoặc lộ thông tin.
  2. **An ninh mạng:** giải mã và kiểm chứng cấu trúc mã VietQR EMVCo, phân tích URL, IDN và IOC, chống prompt injection.
  3. **Trợ lý AI:** trợ lý thanh toán an toàn cho người dùng cuối và AI hỗ trợ chuyên viên Fraud Ops đề xuất, kiểm thử luật chặn.
- **Yêu cầu sản phẩm:**
  - Sản phẩm trực tuyến dùng được ngay qua đường link, không phụ thuộc máy của nhóm. Trung tâm Fraud Ops yêu cầu mã truy cập `OPS_ACCESS_CODE`; mã dùng thử được cấp trong tài liệu hướng dẫn gửi Ban Giám Khảo.
  - AI là thành phần cốt lõi tạo ra giá trị và có cơ chế dự phòng để luôn chạy ổn định khi Ban Giám Khảo trải nghiệm.
- **Bốn thành phần bài nộp:**
  1. **Sản phẩm (PDF tối đa 1 trang A4):** link dùng thử trực tuyến, hướng dẫn và tài khoản dùng thử.
  2. **Mã nguồn (`.zip`):** mã nguồn sạch cùng `README.md` hướng dẫn chạy và kê khai theo **Điều 12 & 28** (tài sản có sẵn, thư viện mã nguồn mở, công cụ AI).
  3. **Tài liệu mô tả (Slide PDF tối đa 10 trang):** nêu rõ vấn đề và giải pháp. Nội dung này được khóa tại thời điểm nộp, không sửa ở Chung kết.
  4. **Video giới thiệu (MP4 tối đa 3 phút):** quay sản phẩm đang chạy thật. Phần vượt quá 3 phút sẽ không được xem.

---

## 2. Khung sản phẩm Tin Pay (`VI | EN`)

- **Định vị so với MoMo/SIMO và nTrust:**
  - Bổ sung hai điểm mù của cảnh báo danh sách đen: tài khoản rác Zero-Day (số tài khoản mới chưa bị tố cáo nên vẫn hiện màu xanh) và ngữ cảnh lừa đảo ngoài ứng dụng thanh toán (chat Zalo, bill giả, công văn VNeID giả, link `.apk`, VietQR gài sẵn).
  - Nối Lá chắn Thanh toán (người dùng cuối) với Trung tâm Fraud Ops (đội ngũ fintech) thành một vòng khép kín: phát hiện ca mới, vẽ đồ thị liên kết, AI đề xuất luật, kiểm thử backtest trên lịch sử, chuyên viên duyệt, luật có hiệu lực ngay trên Lá chắn Thanh toán.
- **Lá chắn Thanh toán (`/`):**
  - Quét ảnh chụp chat/bill/QR (`zxing-wasm` giải mã QR trên ảnh gốc ở trình duyệt rồi mới nén xuống `< 600KB`), dán URL hoặc tin nhắn, mô phỏng bước chuyển tiền VietQR.
  - Tầng 1 luật tĩnh: parser VietQR EMVCo TLV Tag `38`, kiểm tra `CRC-16/CCITT-FALSE`, tra BIN NAPAS; phân tích URL tĩnh (chống SSRF); đối chiếu luật `active` đọc thẳng từ PostgreSQL, không cache RAM; chống prompt injection bằng escape XML; ẩn danh dữ liệu cá nhân trước khi lưu.
  - Tầng 2 Gemini đa phương thức (`@google/genai`, `maxDuration = 60`, timeout `AbortController` `8–9s`, dự phòng luôn trả `HTTP 200`): chấm điểm thao túng tâm lý, phân mức `ALLOW / WARN / COOLING-OFF 60s / BLOCK`, giải thích bằng ngôn ngữ đời thường kèm `3` câu hỏi xác minh ngược, tải hồ sơ pháp chứng dạng JSON hoặc in PDF, `5` kịch bản demo bấm một lần, chuyển đổi `VI | EN`.
- **Trung tâm Fraud Ops (`/workspace`):**
  - Đăng nhập bằng mã truy cập `OPS_ACCESS_CODE` (khi chạy cục bộ mà chưa đặt mã thì đăng nhập một lần bấm), hàng đợi ca Zero-Day đã ẩn danh dữ liệu cá nhân, cập nhật bằng polling mỗi `4–5s` khi tab đang hiển thị (`document.visibilityState === 'visible'`).
  - Fraud Entity Graph (`@xyflow/react`) liên kết các ca trùng BIN, STK đã che, domain hoặc kịch bản lừa đảo.
  - AI đề xuất luật chặn, chạy backtest trên tập giao dịch lịch sử (báo rõ số ca lừa đảo bắt thêm và tỷ lệ chặn nhầm), bấm **Approve** để đẩy luật vào PostgreSQL và chặn ngay trên Lá chắn Thanh toán.
- **Ngoài phạm vi:** không chuyển tiền thật qua ngân hàng hay ví MoMo; không làm ứng dụng di động Android/iOS; không dùng Redis hoặc WebSocket; không huấn luyện model PyTorch; không tách server Python riêng.

---

## 3. Cấu phần sản phẩm và tiêu chí kiểm chứng

| Cấu phần | Nội dung | Tiêu chí kiểm chứng |
| :--- | :--- | :--- |
| Nền tảng | Next.js App Router, TypeScript strict, Tailwind, Drizzle với Neon HTTP và Docker Compose Postgres local, từ điển `VI/EN`, `/api/health` | `npm.cmd run lint`, `npx.cmd tsc --noEmit`, `npm.cmd test`, `npm.cmd run build` đều đạt |
| Lõi Tầng 1 và dữ liệu | `vietqr.ts` (TLV, CRC16, BIN NAPAS), `url-forensics.ts` (chống SSRF), `prompt-guard.ts` (escape XML, ẩn danh dữ liệu cá nhân), `rule-engine.ts`, engine backtest, schema và seed | Bộ kiểm thử đơn vị và tích hợp đạt toàn bộ, gồm test vector VietQR thật |
| Tầng 2 và Lá chắn Thanh toán | Client đọc QR trước rồi nén `< 600KB`, `/api/analyze`, Safe Checkout Sandbox, `5` kịch bản demo, hồ sơ pháp chứng, giao diện `VI/EN` | Kiểm thử cả chế độ AI chạy thật lẫn mô phỏng timeout/`429` để kiểm tra dự phòng; duyệt giao diện desktop và mobile |
| Trung tâm Fraud Ops | Hàng đợi ca, Entity Graph, đề xuất luật bằng AI, backtest, duyệt luật đẩy live; bộ đánh giá vàng `40` mẫu Việt Nam (mở rộng thành `134` ca) | Luồng khép kín *ca mới → backtest → duyệt luật → quét lại trên Lá chắn Thanh toán bị `BLOCK` ngay* đạt; số liệu đo thật được ghi trong `docs/EVAL_REPORT.md` |
| Triển khai và bảo mật | Vercel production, Neon, giới hạn tần suất, `gitleaks`, thử rút khóa API để kiểm chứng dự phòng trên link thật | Link thật phản hồi `200 OK`; `0` leak bí mật; thành viên không chuyên kỹ thuật thử nghiệm đạt yêu cầu |
| Đóng gói và nộp bài | PDF hướng dẫn `1` trang A4, mã nguồn `.zip` sạch kèm kê khai Điều 12 & 28, Slide PDF `<= 10` trang, video MP4 `<= 3` phút | Đủ `4` file đúng giới hạn trang và thời lượng; mở link trực tuyến trong trình duyệt ẩn danh chạy hoàn chỉnh |
