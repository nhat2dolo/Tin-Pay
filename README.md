# TinPay — Trợ lý an toàn trước giao dịch và Trung tâm Fraud Ops

Sản phẩm dự thi **MoMo Tech Contest 2026**, hỗ trợ song ngữ Tiếng Việt và English.

- **Trải nghiệm trực tuyến:** <https://tin-pay.vercel.app/>
- **Tài liệu chuyên sâu:** [Kiến trúc hệ thống](docs/ARCHITECTURE_MAP.md) · [Quyết định thiết kế](docs/DECISIONS.md) · [Báo cáo đánh giá](docs/EVAL_REPORT.md) · [Partner API](docs/PARTNER_API.md) · [Kịch bản demo](docs/DEMO_SCRIPT.md).

---

## 1. Giới thiệu

TinPay bổ trợ lớp cảnh báo danh sách đen truyền thống trước hai điểm mù phổ biến: tài khoản trung gian mới chưa có lịch sử tố cáo và ngữ cảnh lừa đảo diễn ra ngoài ứng dụng ví như tin nhắn giả danh, hóa đơn giả, liên kết tải mã độc hay mã VietQR gài sẵn số tiền. Hệ thống gồm hai phần liên thông: **Lá chắn Thanh toán** (`/`) cho người dùng cuối kiểm tra ảnh chụp, tin nhắn, liên kết và mã QR trước khi chuyển tiền; **Trung tâm Fraud Ops** (`/workspace`) cho chuyên viên theo dõi ca nghi ngờ đã ẩn danh dữ liệu cá nhân, điều tra mạng lưới liên kết, kiểm thử luật chặn trên dữ liệu lịch sử rồi kích hoạt chặn tức thì; kèm API tích hợp đối tác `POST /api/v1/check`.

---

## 2. Công nghệ sử dụng

- **Next.js `^16.4.6` (App Router), React `^19.3.1`, TypeScript `^5.9.3`, Tailwind CSS `^4.3.5`:** xây dựng giao diện đáp ứng đa thiết bị, route API và sinh ảnh OpenGraph.
- **PostgreSQL với Drizzle ORM `^0.45.4`:** dùng `@neondatabase/serverless` trên môi trường serverless và `pg` cho Docker cục bộ, không phụ thuộc một nhà cung cấp hạ tầng.
- **Zod `^4.6.7`:** kiểm tra chặt dữ liệu đầu vào và chuẩn hóa schema đầu ra cho AI.
- **`zxing-wasm` `^3.1.7` và file WebAssembly tự lưu trữ:** giải mã mã QR VietQR và QR ví ngay trên trình duyệt từ ảnh gốc trước khi nén ảnh gửi lên máy chủ.
- **`@xyflow/react` `^13.0.2` và `lucide-react` `^1.78.0`:** trực quan hóa bản đồ mạng lưới gian lận tại Trung tâm Fraud Ops.
- **Google Gemini API qua `@google/genai` `^3.6.1`:** phân tích đa phương thức (`gemini-3.5-flash-lite`, dự phòng `gemini-3.1-flash-lite`) và truy xuất tương đồng kịch bản (`gemini-embedding-001`), luôn giữ cơ chế dự phòng trả `HTTP 200`.
- **Vitest `^5.1.1`, ESLint `^9.39.5`, `tsx` `^4.21.0`:** chạy `181` bài kiểm thử tự động qua `12` tệp, kiểm tra mã nguồn tĩnh và đánh giá độ chính xác trên `134` tình huống kiểm thử (xem [docs/EVAL_REPORT.md](docs/EVAL_REPORT.md)).

---

## 3. Hướng dẫn cài đặt và chạy cục bộ

### Biến môi trường

Sao chép `.env.example` sang `.env` khi chạy cục bộ; không đưa bí mật thật vào mã nguồn Git.

| Biến môi trường | Bắt buộc ở production | Mặc định / Vai trò |
| :--- | :--- | :--- |
| `DATABASE_URL` | Có | Chuỗi kết nối PostgreSQL cục bộ hoặc Neon Serverless. |
| `DATABASE_DRIVER` | Tùy chọn | `auto` mặc định, tự phân biệt driver `neon-http` và `pg`. |
| `GEMINI_API_KEY` | Khuyến nghị | Khóa Google AI Studio cho tầng phân tích AI; bỏ trống vẫn chạy tầng luật tĩnh. |
| `GEMINI_PRIMARY_MODEL` | Tùy chọn | Mặc định `gemini-3.5-flash-lite`. |
| `GEMINI_FALLBACK_MODEL` | Tùy chọn | Mặc định `gemini-3.1-flash-lite`. |
| `HEALTHCHECK_TOKEN` | Có | Token qua header `x-health-token` cho `/api/health?deep=1`. |
| `IOC_HMAC_SECRET` | **Bắt buộc** | Khóa `HMAC-SHA256` ẩn danh số tài khoản và số điện thoại. |
| `OPS_ACCESS_CODE` | **Bắt buộc** | Mã đăng nhập `/workspace`, hỗ trợ một mã hoặc danh sách `Nhãn:mã`. |
| `OPS_SESSION_SECRET` | Khuyến nghị | Khóa ký cookie phiên đăng nhập Fraud Ops. |
| `OPS_LOGIN_WEBHOOK_URL` | Tùy chọn | Discord webhook thông báo đăng nhập vào `/workspace`. |
| `PARTNER_API_KEY` | Tùy chọn | Khóa xác thực header `x-api-key` cho `POST /api/v1/check`. |
| `GEMINI_DAILY_CAP` | Tùy chọn | Số nguyên dương khai báo hạn mức tham chiếu. |
| `NEXT_PUBLIC_APP_NAME` | Tùy chọn | Tên hiển thị ứng dụng (`Tin Pay`). |
| `NEXT_PUBLIC_SITE_URL` | Tùy chọn | Đường dẫn chuẩn cho thẻ metadata và OpenGraph. |

### Lệnh chạy và kiểm chứng trên Windows PowerShell

```powershell
# Cài đặt thư viện và chuẩn bị PostgreSQL cục bộ
npm.cmd install
copy .env.example .env
docker compose up -d
npx.cmd drizzle-kit migrate

# Khởi chạy ứng dụng cục bộ (vào /workspace bấm "Nạp Seed (65 GD + 3 Rule)")
npm.cmd run dev

# Kiểm tra chất lượng mã nguồn, kiểm thử tự động, benchmark và build production
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd test
npm.cmd run eval -- --mode=tier1 --dataset=all
npm.cmd run build
gitleaks detect --source . -v
```

---

## 4. Kê khai tài sản có sẵn, thư viện mã nguồn mở và công cụ AI

### Tài sản có sẵn và thư viện mã nguồn mở

Toàn bộ mã nguồn nghiệp vụ trong `src/` được nhóm tự viết bằng TypeScript cho cuộc thi, dựa trên các thư viện và tài sản sau:

| Thành phần | Nguồn gốc / Giấy phép | Mục đích sử dụng |
| :--- | :--- | :--- |
| Next.js, React, TypeScript, Tailwind CSS | Mã nguồn mở (MIT) | Khung ứng dụng full-stack và giao diện người dùng. |
| Zod, Drizzle ORM, `drizzle-kit` | Mã nguồn mở (MIT / Apache-2.0) | Kiểm tra schema và truy vấn, migration PostgreSQL. |
| `@neondatabase/serverless`, `pg` | Mã nguồn mở (MIT) | Kết nối PostgreSQL trên serverless và máy cục bộ. |
| `zxing-wasm` và `public/wasm/zxing_reader.wasm` | Mã nguồn mở (MIT) | Giải mã QR trên trình duyệt không phụ thuộc CDN ngoài. |
| `@xyflow/react`, `lucide-react` | Mã nguồn mở (MIT / ISC) | Vẽ đồ thị mạng lưới gian lận và bộ icon giao diện. |
| `@google/genai` | SDK chính thức (Apache-2.0) | Kết nối Google Gemini API. |
| ESLint, `eslint-config-next`, Vitest, `tsx` | Mã nguồn mở (MIT) | Kiểm tra tĩnh, chạy `181` bài test và kịch bản đánh giá. |
| Logo TinPay (`public/brand/tinpay-mark.png`, `src/app/icon.png`) | Nhóm tự thiết kế riêng | Nhận diện thương hiệu trên thanh tiêu đề và favicon trình duyệt. |
| Bộ dữ liệu đánh giá tổng hợp & `src/lib/core/scam-corpus.json` | Nhóm tự biên soạn và sinh vector từ Gemini API | Bộ `134` tình huống kiểm thử và `45` vector kịch bản mẫu đã ẩn danh dữ liệu cá nhân. |

### Kho GitHub tham khảo kiến trúc

Các kho công khai dưới đây chỉ được tham khảo về cấu trúc nghiệp vụ; toàn bộ mã nguồn nghiệp vụ của TinPay được nhóm tự viết mới, không sao chép mã.

| Nhóm tham khảo | Repository GitHub | Giấy phép | Mục đích tham khảo |
| :--- | :--- | :--- | :--- |
| Đặc tả VietQR EMVCo Tag `38` | `sophie-nguyenthuthuy/data-engineering`, `shinxz12/napas-qr-python`, `hitechcloudvn/vietqr-core-sdk`, `duythien0912/tiemquen`, `nguyenquocanhz/vietqr-emvco` | Chưa ghi nhận | Đối chiếu cấu trúc TLV Tag `38` và kiểm tra checksum CRC-16. |
| Mô hình bảng rule và case Fraud Ops | `Javeria-Sami/Fraud_Detection_by_Javeria`, `reddymohini2006-debug/fraud_detection` | Chưa ghi nhận | Cách tách bảng rule, case và ý tưởng kiểm thử trước khi kích hoạt. |
| Đồ thị thực thể điều tra gian lận | `riteshkushwaha7/PaisaTrace`, `PraveenMudalgeri/v0-financial-forensics-engine`, `btechsurviver/fraud-detection` | Chưa ghi nhận | Bố cục đồ thị liên kết thực thể và khung chi tiết nút. |
| Đồ thị tài chính | `samarthbanodia/finspark` | MIT | Cách biểu diễn nút và cạnh rủi ro trên giao diện phân tích. |
| Cô lập đầu vào và kiểm soát AI | `NIKHIL-07-CYBER/disputesentry-ai` | MIT | Mẫu escape XML cô lập nội dung người dùng và bước duyệt thủ công. |
| Dự phòng hạn mức Gemini Vision | `sandeepdara-sd/Owedback`, `sooraj20-dev/Fortis` | Chưa ghi nhận | Mẫu gọi phân tích đa phương thức kèm model dự phòng. |
| Bối cảnh bài toán chống lừa đảo | `Suhan-113/FraudGuard`, `srutinadar26/UPI-sentinel`, `roshankarthik1411/Scam-Guard-AI`, `jaisurya0726-cyber/FraudShield`, `jube-home/aml-fraud-transaction-monitoring` | Chưa ghi nhận | Khảo sát hiện trạng bài toán chống gian lận thanh toán. |

### Công cụ AI sử dụng

| Công cụ AI | Phạm vi sử dụng |
| :--- | :--- |
| **Google Gemini API (`@google/genai`)** | Chạy trực tiếp trong sản phẩm cho phân tích đa phương thức (`gemini-3.5-flash-lite`, dự phòng `gemini-3.1-flash-lite`) và truy xuất tương đồng kịch bản (`gemini-embedding-001`). |
| **Kiro IDE & trợ lý lập trình AI** | Hỗ trợ tổ chức cấu trúc mã nguồn, viết kiểm thử tự động và rà soát lỗi kỹ thuật. |
