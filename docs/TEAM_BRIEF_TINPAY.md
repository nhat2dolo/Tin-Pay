# BẢN HƯỚNG DẪN ĐỒNG ĐỘI — DỰ ÁN `Tin Pay` (MoMo Tech Contest 2026)

> **Dành cho:** 2 thành viên phụ trách Dữ liệu lừa đảo, Kiểm thử trải nghiệm (UX), Slide & Video Demo *(không cần biết lập trình — nhưng đóng góp 50% điểm Chung kết)*.  
> **Hạn chót nộp bài:** **`23:59:59 ngày 03/12/2026`** *(mục tiêu chốt xong trước `18:00` để kịp upload không lỗi mạng)*.

---

## 1. Hiểu Sản Phẩm **`Tin Pay`** Trong 30 Giây

### Vì sao MoMo/ngân hàng đã có cảnh báo mà người dùng vẫn mất tiền?
Hiện tại MoMo và hệ thống **SIMO** của Ngân hàng Nhà nước cảnh báo rất tốt nếu số tài khoản (STK) người nhận đã từng bị tố cáo (**Blacklist**). Tuy nhiên, kẻ lừa đảo hiện nay làm 2 việc khiến cảnh báo cũ bị qua mặt:
1. **Dùng tài khoản rác "Zero-Day" (mới tinh):** Thuê STK chưa từng bị ai báo cáo -> App chuyển tiền vẫn báo **Xanh (An toàn)**.
2. **Thao túng tâm lý ở bên ngoài app (Off-App Context):** Cuộc gọi giả Công an/VNeID, tin nhắn shipper giao hàng, cộng tác viên Shopee, hóa đơn giả, link tải app lạ `.apk`, mã VietQR gài sẵn số tiền... diễn ra trên Zalo/SMS/Facebook trước khi nạn nhân mở ví bấm chuyển tiền.

### `Tin Pay` giải quyết bằng 1 sản phẩm có 2 màn hình liên thông (`VI | EN`)
1. **Mặt 1 — Trợ lý Tiền-Giao-Dịch cho Người dùng (`/`):**
   - Trước khi chuyển tiền, người dùng tải **ảnh chụp chat/hóa đơn/mã VietQR**, dán **link lạ**, hoặc dán **tin nhắn đáng ngờ** vào `Tin Pay` (kèm màn hình giả lập bước chuyển tiền).
   - Hệ thống kiểm tra kỹ thuật mã QR & link trước, sau đó dùng AI phân tích thủ đoạn thao túng -> đưa ra **4 mức cảnh báo** (`An toàn` / `Thận trọng` / `Tạm dừng 60 giây` / `Chặn khẩn cấp`), **giải thích bằng tiếng Việt bình dân** để người lớn tuổi đọc hiểu ngay, kèm **3 câu hỏi để người dùng hỏi ngược lại kẻ đang hối thúc chuyển tiền**.
2. **Mặt 2 — Bàn làm việc cho Đội ngũ Vận hành Fintech (`/workspace`):**
   - Các ca nghi lừa đảo kiểu mới (đã che thông tin cá nhân như STK/SĐT) tự động chảy về màn hình chuyên viên chống gian lận.
   - AI tự vẽ **Sơ đồ liên kết mạng lưới lừa đảo**, đề xuất **Luật chặn mới**, và **chạy thử nghiệm (Backtest) trên lịch sử giao dịch cũ** để kiểm tra xem luật đó có chặn nhầm người dùng thật không.
   - Chuyên viên bấm **Duyệt (Approve)** -> Luật chặn mới có hiệu lực **ngay lập tức** bên Mặt 1 cho toàn bộ người dùng!

---

## 2. Phân Công Cụ Thể & Mốc Thời Gian Từng Thành Viên

> [!CAUTION] **Quy tắc Bảo mật Dữ liệu Mẫu (Tuyệt đối tuân thủ)**
> Mọi ảnh chụp/tin nhắn/số tài khoản/số điện thoại thu thập làm mẫu **BẮT BUỘC phải che hoặc đổi sang dữ liệu giả định** trước khi đưa lên Google Sheet công khai hay đưa vào hệ thống demo. Tuyệt đối không dùng thông tin cá nhân thật của người quen hoặc thông tin bảo mật (email nội bộ, mật khẩu webex/tài khoản) trong repo hay tài liệu công khai.

### 👤 Thành viên 2 — Phụ trách Dữ Liệu Lừa Đảo VN, Kịch Bản Demo & Hướng Dẫn Sử Dụng

| Hạn chót | Đầu việc cụ thể | Tiêu chuẩn bàn giao |
| :--- | :--- | :--- |
| **`23/11` (Tối)** | Gửi **5–7 chuỗi văn bản mã VietQR mẫu** | Dùng app camera/quét QR đọc chuỗi ký tự thô (`00020101...`) từ các ngân hàng phổ biến (VCB, MB, TCB, BIDV, ví điện tử) để kỹ sư kiểm tra chuẩn giải mã `EMVCo`. *(Gửi riêng qua tin nhắn nhóm, xóa/ẩn STK thật khi đưa vào code public).* |
| **`27/11`** | Hoàn thiện **Bảng 40 Mẫu Kiểm Thử VN (Golden Dataset)** trên Google Sheet | Gồm **25 ca lừa đảo** *(chia 5 nhóm: giả Công an/VNeID, giả Shipper thu phí/hoàn đơn, CTV làm nhiệm vụ, giả người thân/bill chuyển khoản giả, link `.apk`/QR độc hại)* + **15 ca giao dịch SẠCH bình thường** *(chia tiền ăn trưa, đóng học phí, mua hàng shop thật, chuyển tiền gia đình)* để chứng minh sản phẩm không báo nhầm người ngay. *(Cấu trúc cột bên dưới).* |
| **`27/11`** | Viết nội dung **5 Kịch bản Demo 1-Click** trên Web | 5 câu chuyện thực tế gọn trong 3–4 câu/kịch bản (4 ca lừa đảo + 1 ca giao dịch sạch) để Ban Giám Khảo bấm nút dùng thử trong 10 giây. |
| **`02/12`** | Soạn **Tài liệu Hướng dẫn sử dụng (`PDF` tối đa `1` trang A4)** | Gồm: Giới thiệu 2 dòng, Link truy cập trực tuyến `Tin Pay`, Tài khoản demo Surface 2 (nếu cần), và 3 bước bấm thử cho BGK + Kiểm tra bảng kê khai Điều 12 & 28 cùng Tech Lead. |

**Cấu trúc 7 cột Google Sheet cho 40 Mẫu Kiểm Thử (Thành viên 2 điền):**
`ID` | `Nhóm tình huống` | `Loại dữ liệu (Chat/Link/QR/Bill)` | `Nội dung văn bản / Mô tả ảnh (đã ẩn danh)` | `Số tiền (VND)` | `Nhãn đúng kỳ vọng (SAFE / WARN / BLOCK)` | `Lý do giải thích ngắn gọn bằng tiếng Việt`

---

### 👤 Thành viên 3 — Phụ trách UX Thực Tế, Slide Chung Kết (`<= 10` trang) & Video (`<= 3` phút)

| Hạn chót | Đầu việc cụ thể | Tiêu chuẩn bàn giao |
| :--- | :--- | :--- |
| **`25/11`, `28/11`, `01/12`** | **3 Vòng Test Trải Nghiệm Người Dùng Thật** trên link Vercel | Đóng vai *phụ huynh/sinh viên lần đầu dùng* bấm thử toàn bộ Mặt 1 & Mặt 2 trên điện thoại và laptop: báo lại mọi lỗi hiển thị, nút khó tìm, câu cảnh báo AI khó hiểu. |
| **`28/11` -> `01/12`** | Thiết kế **Slide PDF tối đa `10` trang** *(LƯU Ý: Không được sửa Slide ở vòng Chung kết `11/12`!)* | Dựng khung trước ngày `28/11`; ngày `30/11–01/12` điền số liệu đo thật từ hệ thống (`% chính xác`, `% báo nhầm`, `thời gian phản hồi ms`, link demo & mã nguồn) theo đúng bố cục 10 trang bên dưới. |
| **`02/12`** | Quay & dựng **Video Demo MP4 tối đa `3` phút** | Quay trực tiếp sản phẩm đang chạy thật trên domain Vercel (không làm video hoạt hình suông; giữ chặt `<= 2 phút 50 giây` vì BTC cắt mọi phần quá 3 phút). |

**Gợi ý Khung 10 Trang Slide Chuẩn Đề MoMo Tech (`<= 10` trang):**
1. **Trang 1:** Tên sản phẩm **`Tin Pay`** (`VI / EN`) — Tagline + Đội thi.
2. **Trang 2:** Thực trạng & **2 Điểm mù chết người** của hệ thống cảnh báo hiện hành (*Tài khoản rác Zero-Day* & *Ngữ cảnh ngoài app thanh toán*).
3. **Trang 3:** Định vị giải pháp **2 Mặt liên thông** (*Human-Centered. AI-Powered*: bảo vệ Người dùng cuối <-> tăng tốc Chuyên viên Fintech).
4. **Trang 4:** Demo Mặt 1 — **Trợ lý Tiền-Giao-Dịch & Safe Checkout Sandbox** (VietQR Decoder, giải thích dễ hiểu, 3 câu hỏi xác minh ngược).
5. **Trang 5:** Demo Mặt 2 — **Fintech Fraud Ops Workspace** (Entity Graph, AI đề xuất Rule, Historical Backtest đo tỷ lệ chặn nhầm trước khi Approve).
6. **Trang 6:** Kiến trúc Kỹ thuật AI 3 Tầng & Bảo mật AppSec (Tầng 1 Deterministic `< 50ms`, Tầng 2 Gemini Vision + Circuit Breaker Fallback, Chống Prompt Injection, Zero-SSRF).
7. **Trang 7:** Kết quả Thực nghiệm Thật trên **40 Mẫu Giao Dịch Việt Nam** (Precision, Recall, False Positive Rate, Latency Tầng 1 vs Tầng 2).
8. **Trang 8:** So sánh Bổ Trợ Thị Trường (`MoMo SIMO` / `nTrust` / `Scamio` / `Stripe Radar` vs. `Tin Pay`).
9. **Trang 9:** Lộ trình Tích hợp Thực tế vào Ví Điện Tử & Khả năng Mở rộng Doanh nghiệp.
10. **Trang 10:** Tác động Xã hội, Kê khai Minh bạch & Lời kêu gọi Trải nghiệm Live.

**Kịch bản Vàng cho Video MP4 (`2 phút 45 giây`):**
- `0:00 – 0:30`: Tình huống mở đầu nhanh — Kẻ gian dùng **STK mới tinh (Zero-Day)** + đoạn chat giả Shipper/Công an hối thúc quét VietQR -> Hệ thống Blacklist thông thường vẫn báo Xanh.
- `0:30 – 1:25`: Người dùng ném ảnh chụp + mã QR vào **`Tin Pay` (Mặt 1)** -> Hệ thống giải mã VietQR thật, phát hiện thao túng tâm lý, dựng màn hình **Tạm dừng an toàn / Chặn** kèm 3 câu hỏi vạch trần kẻ gian.
- `1:25 – 2:20`: Chuyển sang **Mặt 2 (`/workspace`)** — Ca Zero-Day vừa xuất hiện lập tức trên Bàn làm việc Fintech -> Xem **Entity Graph**, bấm AI sinh **Rule chặn mới + chạy Backtest (`0%` chặn nhầm trên giao dịch sạch)** -> Bấm **Approve**.
- `2:20 – 2:45`: Quay lại Mặt 1 nhập lại chiến dịch lừa đảo tương tự -> Bị **chặn ngay ở Tầng 1 trong `< 50ms`**, chốt màn hình link dùng thử trực tuyến + chuyển đổi `VI | EN`.

---

## 3. Ghi chú Về Công Cụ Tài Trợ Từ BTC (AWS & Kiro)

- Đội thuộc Top 200 đăng ký sớm nên mỗi thành viên được BTC cấp tài khoản **AWS `Kiro Pro+`** (kèm thông tin truy cập tài khoản AWS sandbox `$20` qua email cá nhân của từng bạn).
- Thành viên 2 & 3 **không cần cài đặt phức tạp ngay** trừ khi muốn xem thử buổi webinar hướng dẫn (BTC ghi rõ buổi training ngày `25/11` là **không bắt buộc**). Khi sử dụng các công cụ AI để hỗ trợ viết kịch bản, dịch thuật tiếng Anh/Việt cho Slide hoặc kiểm tra nội dung, chỉ cần báo lại cho Tech Lead để kê khai minh bạch vào bảng **Điều 12 & 28** trong `README.md`.
