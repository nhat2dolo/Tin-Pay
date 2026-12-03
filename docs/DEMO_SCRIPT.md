# KỊCH BẢN DEMO VIDEO — TIN PAY (`MoMo Tech Contest 2026`)

Tài liệu hướng dẫn trình diễn cơ chế uy tín IOC giữa các ca (`case_iocs`) kết hợp vòng lặp giữa Lá chắn Thanh toán và Trung tâm Fraud Ops trong video demo.

---

## 1. Thông điệp cốt lõi cần chứng minh trên hình (90–120 giây)

1. **Chống lách luật bằng cách đổi kịch bản:** Kẻ lừa đảo thường giữ nguyên **tài khoản nhận tiền thuê mướn** nhưng liên tục đổi văn bản chat sang giao dịch đời thường (mua bán đồ cũ, đặt cọc phòng...) để qua mặt bộ lọc từ khóa và AI ngữ cảnh.
2. **Tự động ghi nhớ thực thể rủi ro dưới dạng ẩn danh (`HMAC-SHA256`):** Ngay khi một ca rủi ro cao (`COOLING_OFF` / `BLOCK`) xuất hiện ở Lượt quét 1, thực thể định danh cao (`bank_account`, `phone`, `domain` không thuộc danh sách chính thức/lành tính) được băm `HMAC-SHA256` vào `case_iocs`.
3. **Nâng cảnh báo có kiểm soát, không tự chặn nhầm (trần `79`):** Ở Lượt quét 2, dù tin nhắn hoàn toàn vô hại, Tin Pay tự động phát hiện lịch sử xuất hiện trong 30 ngày qua và nâng lên `WARN` / `COOLING_OFF` (trần cứng `79/100` — tuyệt đối không tự khóa `BLOCK` khi chưa có chuyên viên duyệt). Quyền khóa cứng `BLOCK` thuộc về chuyên viên tại `/workspace` sau khi chạy backtest trên giao dịch lịch sử (`0% FPR`).

---

## 2. Chuẩn bị trước khi bấm máy quay

- Mở trình duyệt ở chế độ cửa sổ rộng (`1920x1080`, zoom `100%`–`110%`) tại Lá chắn Thanh toán (`/`) và tab thứ hai mở sẵn `/workspace`.
- Đảm bảo PostgreSQL / Neon đã kết nối (`persisted: true` hiển thị huy hiệu **"Đã lưu hồ sơ ẩn danh PII"** sau khi quét).
- Nếu đã duyệt rule chặn tài khoản `MB · ****6655` từ lần tập dượt trước, vào `/workspace` -> tab **Quản trị Fraud Rules Live** bấm **Archive** rule đó để bắt đầu từ trạng thái Zero-Day sạch.

---

## 3. Kịch bản Quay 2 Lượt Quét Liên Tiếp (Lá chắn Thanh toán `/`)

### Bước 1 — Lượt quét 1: Nạn nhân đầu tiên gặp kịch bản giả Shipper dùng tài khoản rác Zero-Day

1. Trên Lá chắn Thanh toán (`/`), tại khung **5 kịch bản demo Việt Nam**, bấm chọn **`2. Giả Shipper (Zero-Day Mule)`**.
   - Dữ liệu tự điền: VietQR tài khoản `MB · ****6655` (`970422` / `889900776655`), số tiền `1.500.000 VND`, tin nhắn hối thúc đóng phí hủy thẻ hội viên trong 15 phút.
2. Bấm **"Kiểm tra an toàn ngay"**.
3. **Điểm nhấn thuyết minh trên màn hình:**
   - Hệ thống trả về **`TẠM DỪNG 60 GIÂY · COOLING_OFF`** (`>= 55/100`) kèm 3 câu hỏi xác minh ngược và đếm ngược 60 giây tại **Safe Checkout Sandbox**.
   - Ở lần xuất hiện đầu tiên này, ca chưa tự đếm chính nó (`iocSightings = []`), nhưng hồ sơ ẩn danh PII cùng khóa băm `HMAC-SHA256` của `MB · ****6655` đã được ghi vào `scan_cases` + `case_iocs`.

### Bước 2 — Lượt quét 2: Kẻ gian giữ nguyên STK rác nhưng đổi sang tin nhắn mua đồ cũ vô hại

1. Bấm **"Làm mới"** trên khung nhập liệu Lá chắn Thanh toán (`/`).
2. Dán mã VietQR hợp lệ CRC-16 của **cùng số tài khoản `MB · ****6655`** nhưng mang nội dung chuyển khoản hoàn toàn bình thường (`Thanh toan ban ghe cu`, `350.000 VND`):
   ```text
   00020101021138560010A0000007270126000697042201128899007766550208QRIBFTTA530370454063500005802VN62250821Thanh toan ban ghe cu63041979
   ```
3. Nhập nội dung tin nhắn đời thường (không có từ khóa lừa đảo, không hối thúc):
   ```text
   Mình chuyển 350k tiền mua lại ghế văn phòng cũ nhé, cảm ơn bạn.
   ```
4. Nhập số tiền dự kiến chuyển tại Checkout khớp tuyệt đối:
   ```text
   350000
   ```
5. Bấm **"Kiểm tra an toàn ngay"**.
6. **Điểm nhấn thuyết minh trên màn hình:**
   - Nếu không có lớp Uy tín IOC, tin nhắn mua ghế cũ và mã QR khớp tiền này có điểm tĩnh gốc bằng `0` (`ALLOW`).
   - Nhờ truy vấn lịch sử `case_iocs` trong 30 ngày qua trước khi gọi AI, Tin Pay tự động nâng kết quả lên **`THẬN TRỌNG · WARN`** (`>= 30/100`; hoặc **`COOLING_OFF >= 60/100`** nếu STK đã xuất hiện từ 3 ca cảnh báo trở lên) và hiển thị hộp cảnh báo màu hổ phách ngay đầu thẻ kết quả:
     > **CẢNH BÁO LỊCH SỬ THỰC THỂ (30 NGÀY QUA)**
     > Thực thể **MB · \*\*\*\*6655** đã xuất hiện trong **1** ca cảnh báo khác trong 30 ngày qua
   - Bấm chuyển đổi ngôn ngữ **`VI | EN`** trên thanh điều hướng để cho giám khảo thấy bản dịch song ngữ tức thời (*"Entity MB · \*\*\*\*6655 has appeared in 1 other high-risk alert case(s) in the past 30 days"*).

---

## 4. Khép vòng lặp sang Trung tâm Fraud Ops (`/workspace`) — Tùy chọn nối tiếp (30 giây)

1. Bấm **"Báo cáo ca nghi ngờ lên Fraud Ops"** ngay dưới thẻ kết quả Lượt quét 2.
2. Chuyển sang tab `/workspace`:
   - Chỉ vào **Fraud Entity Graph (`@xyflow/react`)**: nút **`MB · ****6655`** đã tự động gom cụm (**`HUB`**, `degree >= 2`) nối cả ca giả Shipper lẫn ca mua ghế cũ vào cùng một chiến dịch (`CAMPAIGN-1`).
   - Bấm **"Backtest nút trung tâm"** -> kiểm chứng tỷ lệ chặn nhầm **`0%`** trên tập 65 giao dịch lịch sử -> bấm **"Duyệt & Kích hoạt Chặn Live"**.
3. Quay lại Lá chắn Thanh toán (`/`) bấm quét lại Lượt quét 2: lúc này giao dịch bị khóa cứng **`CHẶN KHẨN CẤP · BLOCK`** (`>= 90/100`) ngay ở Tầng 1 (mục tiêu thiết kế `< 50ms`, `0` lượt gọi Gemini).
