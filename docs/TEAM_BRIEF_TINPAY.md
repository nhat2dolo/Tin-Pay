# Tin Pay — Tóm tắt sản phẩm và hồ sơ nộp bài (MoMo Tech Contest 2026)

> **Dành cho:** các thành viên phụ trách dữ liệu lừa đảo, kiểm thử trải nghiệm, slide và video demo. Không cần biết lập trình.  
> **Hạn nộp bài:** `23:59:59 ngày 03/12/2026`. **Chung kết Top 5:** `11/12/2026`.

---

## 1. Sản phẩm trong 30 giây

### Vì sao đã có cảnh báo mà người dùng vẫn mất tiền?

MoMo và hệ thống SIMO của Ngân hàng Nhà nước cảnh báo tốt khi số tài khoản người nhận đã từng bị tố cáo. Kẻ lừa đảo vượt qua bằng hai cách:

1. **Dùng tài khoản rác Zero-Day:** thuê số tài khoản mới tinh chưa ai báo cáo, nên ứng dụng chuyển tiền vẫn báo xanh.
2. **Thao túng tâm lý bên ngoài ứng dụng:** cuộc gọi giả Công an/VNeID, tin nhắn shipper, cộng tác viên Shopee, hóa đơn giả, link tải ứng dụng lạ `.apk`, mã VietQR gài sẵn số tiền. Tất cả diễn ra trên Zalo, SMS hoặc Facebook trước khi nạn nhân mở ví.

### Tin Pay có hai màn hình liên thông (`VI | EN`)

1. **Lá chắn Thanh toán (`/`), dành cho người dùng:**
   - Trước khi chuyển tiền, người dùng tải ảnh chụp chat/hóa đơn/mã VietQR, dán link lạ hoặc tin nhắn đáng ngờ. Màn hình Safe Checkout Sandbox mô phỏng bước chuyển tiền.
   - Hệ thống kiểm tra kỹ thuật mã QR và link trước, rồi dùng AI phân tích thủ đoạn thao túng. Kết quả có `4` mức: `An toàn`, `Thận trọng`, `Tạm dừng 60 giây`, `Chặn khẩn cấp`, giải thích bằng tiếng Việt dễ hiểu và `3` câu hỏi để người dùng hỏi ngược lại kẻ đang hối thúc.
2. **Trung tâm Fraud Ops (`/workspace`), dành cho đội vận hành fintech:**
   - Các ca nghi lừa đảo kiểu mới, đã che thông tin cá nhân như STK và SĐT, chảy về màn hình của chuyên viên.
   - Hệ thống vẽ sơ đồ liên kết mạng lưới lừa đảo, AI đề xuất luật chặn mới và chạy thử luật đó trên lịch sử giao dịch để kiểm tra có chặn nhầm người dùng thật không.
   - Chuyên viên bấm **Approve**, luật có hiệu lực ngay trên Lá chắn Thanh toán cho mọi người dùng.

---

## 2. Phân công hồ sơ nộp bài

> **Quy tắc bảo mật dữ liệu mẫu (bắt buộc):** mọi ảnh chụp, tin nhắn, số tài khoản, số điện thoại dùng làm mẫu phải được che hoặc đổi sang dữ liệu giả định trước khi đưa lên Google Sheet công khai hay vào hệ thống demo. Không dùng thông tin cá nhân thật của người quen, không đưa thông tin bảo mật nội bộ (email, mật khẩu) vào repo hay tài liệu công khai.

### Dữ liệu lừa đảo, kịch bản demo và hướng dẫn sử dụng

| Đầu việc | Tiêu chuẩn bàn giao |
| :--- | :--- |
| Chuỗi văn bản mã VietQR mẫu | `5–7` chuỗi đọc bằng ứng dụng quét QR (dạng `00020101...`) từ các ngân hàng và ví phổ biến (VCB, MB, TCB, BIDV, ví điện tử) để kỹ sư kiểm tra chuẩn giải mã EMVCo. Gửi riêng qua tin nhắn nhóm, xóa hoặc ẩn STK thật khi đưa vào mã nguồn công khai. |
| Bảng `40` mẫu kiểm thử Việt Nam trên Google Sheet | `25` ca lừa đảo thuộc `5` nhóm (giả Công an/VNeID, giả shipper thu phí hoàn đơn, cộng tác viên làm nhiệm vụ, giả người thân hoặc bill chuyển khoản giả, link `.apk`/QR độc hại) và `15` ca giao dịch sạch (chia tiền ăn trưa, đóng học phí, mua hàng shop thật, chuyển tiền gia đình) để chứng minh sản phẩm không báo nhầm. |
| `5` kịch bản demo bấm một lần | Mỗi kịch bản `3–4` câu: `4` ca lừa đảo và `1` ca giao dịch sạch, để Ban Giám Khảo dùng thử trong `10` giây. |
| Tài liệu hướng dẫn sử dụng (PDF tối đa `1` trang A4) | Giới thiệu `2` dòng, link truy cập `Tin Pay`, mã truy cập Trung tâm Fraud Ops, `3` bước bấm thử cho Ban Giám Khảo, và bảng kê khai Điều 12 & 28 đã đối chiếu với kỹ sư. |

Cấu trúc `7` cột của Google Sheet: `ID` | `Nhóm tình huống` | `Loại dữ liệu (Chat/Link/QR/Bill)` | `Nội dung văn bản / Mô tả ảnh (đã ẩn danh)` | `Số tiền (VND)` | `Nhãn đúng kỳ vọng (SAFE / WARN / BLOCK)` | `Lý do giải thích ngắn gọn bằng tiếng Việt`.

### Trải nghiệm người dùng, slide và video

| Đầu việc | Tiêu chuẩn bàn giao |
| :--- | :--- |
| Thử trải nghiệm người dùng thật trên link Vercel | Đóng vai phụ huynh hoặc sinh viên lần đầu dùng, thử toàn bộ hai màn hình trên điện thoại và laptop. Báo lại mọi lỗi hiển thị, nút khó tìm, câu cảnh báo khó hiểu. |
| Slide PDF tối đa `10` trang | Điền số liệu đo thật từ `docs/EVAL_REPORT.md` (độ chính xác, tỷ lệ báo nhầm, thời gian phản hồi, link demo và mã nguồn) theo bố cục bên dưới. Slide bị khóa khi nộp, không sửa ở vòng Chung kết. |
| Video demo MP4 tối đa `3` phút | Quay trực tiếp sản phẩm đang chạy trên domain Vercel, không dùng video hoạt hình. Giữ tối đa `2 phút 50 giây` vì Ban Tổ Chức cắt phần vượt quá `3` phút. |

**Bố cục `10` trang slide:**

1. Tên sản phẩm **Tin Pay** (`VI / EN`), tagline và đội thi.
2. Thực trạng và hai điểm mù của hệ thống cảnh báo hiện hành: tài khoản rác Zero-Day và ngữ cảnh ngoài ứng dụng thanh toán.
3. Định vị giải pháp hai màn hình liên thông (*Human-Centered. AI-Powered*): bảo vệ người dùng cuối và tăng tốc chuyên viên fintech.
4. Demo Lá chắn Thanh toán: giải mã VietQR, giải thích dễ hiểu, `3` câu hỏi xác minh ngược, Safe Checkout Sandbox.
5. Demo Trung tâm Fraud Ops: Entity Graph, AI đề xuất luật, backtest trên lịch sử đo tỷ lệ chặn nhầm trước khi Approve.
6. Kiến trúc `2` tầng và bảo mật: Tầng 1 luật tĩnh, Tầng 2 Gemini kèm cơ chế dự phòng, chống prompt injection, chống SSRF.
7. Kết quả thực nghiệm trên bộ `134` ca (Precision, Recall, FPR, độ trễ Tầng 1 và Tầng 2). Dùng `5` gạch đầu dòng trong `docs/EVAL_REPORT.md` mục 6.
8. So sánh bổ trợ với `MoMo SIMO`, `nTrust`, `Scamio`, `Stripe Radar`.
9. Lộ trình tích hợp vào ví điện tử và khả năng mở rộng cho doanh nghiệp.
10. Tác động xã hội, kê khai minh bạch và lời mời trải nghiệm trực tuyến.

**Kịch bản video (`2 phút 45 giây`):**

- `0:00 – 0:30`: tình huống mở đầu. Kẻ gian dùng STK mới tinh cùng đoạn chat giả shipper hoặc Công an hối thúc quét VietQR. Danh sách đen thông thường vẫn báo xanh.
- `0:30 – 1:25`: người dùng đưa ảnh chụp và mã QR vào Lá chắn Thanh toán. Hệ thống giải mã VietQR, phát hiện thao túng tâm lý, hiện màn hình tạm dừng hoặc chặn kèm `3` câu hỏi vạch trần kẻ gian.
- `1:25 – 2:20`: chuyển sang Trung tâm Fraud Ops. Ca Zero-Day vừa quét đã nằm trong hàng đợi; xem Entity Graph, bấm AI sinh luật chặn và chạy backtest (`0%` chặn nhầm trên giao dịch sạch của tập seed), rồi bấm Approve.
- `2:20 – 2:45`: quay lại Lá chắn Thanh toán, nhập chiến dịch lừa đảo tương tự. Lần này bị chặn ngay ở Tầng 1 mà không cần gọi Gemini. Kết thúc bằng link dùng thử và chuyển đổi `VI | EN`.

---

## 3. Công cụ AI và kê khai

Khi dùng công cụ AI để soạn kịch bản, dịch Slide Việt-Anh hoặc kiểm tra nội dung, báo lại cho kỹ sư phụ trách để bổ sung vào bảng kê khai **Điều 12 & 28** trong `README.md`.
