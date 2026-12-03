# Trạng thái sản phẩm — Tin Pay (MoMo Tech Contest 2026)

- **Bản chạy trực tuyến:** `https://tin-pay.vercel.app/` (duy trì liên tục đến hết Chung kết `2026-12-11`).
- **Mốc cuộc thi:** hạn nộp bài `2026-12-03 23:59:59`, Chung kết `2026-12-11`.
- **Môi trường phát triển:** Windows 11, `Node v24.15.0`. PowerShell ExecutionPolicy chặn `npm.ps1` và `npx.ps1`, vì vậy luôn dùng `npm.cmd` và `npx.cmd`. File `.env` không bao giờ được đọc, in hay commit; công cụ dòng lệnh cần khóa API chỉ nạp qua `tsx --env-file=.env`. Lưu ý: `tsx -e` chạy qua `npx.cmd` cắt chuỗi ở dòng xuống dòng đầu tiên, nên mã chạy trực tiếp phải gộp thành một dòng.

## 1. Năng lực đã hoàn thiện

| Nhóm | Nội dung | Tài liệu chi tiết |
| :--- | :--- | :--- |
| Lá chắn Thanh toán (`/`) | Đọc ảnh chat/bill, giải mã VietQR EMVCo và QR ví trên trình duyệt, phân tích URL tĩnh, Tầng 1 luật tĩnh, Tầng 2 Gemini đa phương thức, kết quả 4 mức, `3` câu hỏi xác minh ngược, Safe Checkout Sandbox, `5` kịch bản demo | `docs/ARCHITECTURE_MAP.md`, `docs/DECISIONS.md` (`ADR-002`, `ADR-003`) |
| Tầng 1 luật tĩnh | Mâu thuẫn giữa chat và QR, hợp nhất rủi ro Noisy-OR, `10` nhóm kịch bản lừa đảo Việt Nam, khử ngụy trang chữ | `ADR-003` |
| Uy tín IOC | STK/SĐT/domain xuất hiện ở ca rủi ro trong `30` ngày, trần `79` | `ADR-006` |
| Truy xuất kịch bản tương tự | Corpus `45` entry, embedding `768d` int8, ngưỡng `0.90`, dùng làm gợi ý cho Gemini | `ADR-006`, `docs/EVAL_REPORT.md` |
| Streaming | NDJSON 2 pha qua `POST /api/analyze?stream=1` | `ADR-006` |
| Dễ dùng | Action Card, đọc kết quả bằng giọng nói, chế độ Easy-Read | `ADR-006` |
| Trung tâm Fraud Ops (`/workspace`) | Đăng nhập có kiểm toán, hàng đợi ca đã ẩn danh, Entity Graph, gom cụm chiến dịch, AI Campaign Brief, đề xuất luật bằng AI, backtest trên `65` giao dịch seed, rào chắn an toàn cho luật, duyệt luật chặn tức thì | `ADR-004`, `ADR-005`, `ADR-006` |
| Partner API | `POST /api/v1/check`, không lưu trạng thái, xác thực `x-api-key` | `docs/PARTNER_API.md` |
| Giao diện thương hiệu | Chủ đề hồng MoMo, logo TinPay 2 thẻ nghiêng và favicon, giao diện song ngữ Tiếng Việt và English | `README.md` mục 6 |

## 2. Kết quả kiểm tra gần nhất đã ghi nhận

Các số liệu dưới đây được ghi từ lần chạy gần nhất, không được chạy lại khi cập nhật tài liệu. Chạy lại các lệnh trong `AGENTS.md` mục 4 để xác nhận trước khi nộp.

- `npm.cmd run lint`: PASS (exit `0`).
- `npx.cmd tsc --noEmit`: PASS (exit `0`).
- `npm.cmd test`: **`12` file, `181/181 PASS`**, chia theo nhóm: kiểm tra khởi tạo `12`, lõi Tầng 1 `49`, `/api/analyze` `21`, Trung tâm Fraud Ops `11`, đánh giá và metadata `3`, hardening `14`, uy tín IOC `9`, embedding `13`, campaign brief `4`, bộ đánh giá `21`, streaming và UX `5`, Partner API và QR ví `19`.
- `npm.cmd run build`: PASS (`8/8` trang tĩnh, `12` API route, favicon `/icon.png`).
- `gitleaks detect --source . -v`: PASS (`0` leak, `22` commit đã quét).

## 3. Kết quả đánh giá thực nghiệm (`docs/EVAL_REPORT.md`)

- **Tầng 1 trên `134` ca:** `TP 59 | FP 0 | TN 47 | FN 28`. Precision `59/59` [`93.9–100%`], FPR `0/47` [`0–7.6%`], Recall `67.8%`.
- **Tập khó `hard-40`:**
  - Tầng 1 + embedding: Recall `16/30` (53.3%), FPR `0/10`.
  - Hybrid: Recall `27/30` (90.0%, CI `74.4–96.5%`), FPR `0/10` (CI `0–27.8%`), Exact 4-Level `18/40`. Tầng 2: `37` ca có Gemini trả lời, `3` ca rơi về Tầng 1, `rateLimitedAfterRetries 0`. Các ca bỏ sót: `HARD-03` (cả hai model lỗi), `HARD-18`, `HARD-22`.
  - Phiên bản thử nghiệm ban đầu (gộp điểm embedding vào sàn của Tầng 1) cho Recall `30/30` nhưng FPR `7/10`; phiên bản hiệu chỉnh cuối đưa FPR về `0/10` và Recall về `27/30`.
- **Ảnh (`n=20`, đo với prompt ở phiên bản ban đầu, chưa đo lại):** Hybrid Recall `12/12`, FPR `2/8` (cả hai ca do Gemini gián đoạn); `IMG-10/11/12` đều `BLOCK`.
- **Demo #5 `clean-lunch-split`:** `ALLOW` (5), cosine cao nhất `0.8485` thấp hơn ngưỡng, `0` gợi ý ngữ nghĩa, Gemini model chính trả lời.

## 4. Checklist vận hành và nộp bài

- [ ] Đẩy mã lên `origin/main` và xác nhận Vercel deploy thành công. Sau đó không sửa mã nguồn nữa.
- [ ] Nạp seed và tạo `3` ca leo thang trên production để Entity Graph hiện `CAMPAIGN-1` và bản tóm tắt AI.
- [ ] Kiểm tra giao diện mobile `390px` cho Lá chắn Thanh toán và Trung tâm Fraud Ops.
- [ ] Slide `<= 10` trang (nội dung trang kết quả lấy từ `docs/EVAL_REPORT.md` mục 6).
- [ ] Hướng dẫn sử dụng `<= 1` trang A4.
- [ ] Video demo `<= 3` phút.
- [ ] Chạy `gitleaks detect --source . -v` trên bản cuối.
- [ ] Dùng `git archive` tạo file `.zip` mã nguồn để nộp.
