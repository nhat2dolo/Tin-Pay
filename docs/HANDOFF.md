# Hướng dẫn vận hành & triển khai — Tin Pay

- **Repo:** `C:\Users\NC\Projects\momo-tech-2026` (nhánh `main`).
- **Bản chạy trực tuyến:** `https://tin-pay.vercel.app/`, duy trì đến hết Chung kết `2026-12-11`.
- **Trạng thái sản phẩm và số liệu kiểm tra:** xem `docs/CURRENT_STATE.md`.

## 1. Kiểm tra trước khi triển khai

Chạy trong Windows PowerShell (`Node v24.15.0`, luôn dùng hậu tố `.cmd`):

```powershell
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd test
npm.cmd run build
gitleaks detect --source . -v
```

Lần chạy gần nhất đã ghi nhận: lint và `tsc` thoát với mã `0`, `npm.cmd test` đạt `12` file với `181/181` bài, build đạt `8/8` trang tĩnh và `12` API route, gitleaks `0` leak.

## 2. Biến môi trường trên Vercel

| Nhóm | Biến |
| :--- | :--- |
| Bắt buộc | `DATABASE_URL`, `IOC_HMAC_SECRET`, `OPS_ACCESS_CODE`, `HEALTHCHECK_TOKEN` |
| Khuyến nghị | `GEMINI_API_KEY` (thiếu thì hệ thống chạy bằng Tầng 1), `OPS_SESSION_SECRET` (tách khỏi `IOC_HMAC_SECRET`) |
| Tùy chọn | `PARTNER_API_KEY` (mở Partner API), `OPS_LOGIN_WEBHOOK_URL` (Discord), `GEMINI_PRIMARY_MODEL`, `GEMINI_FALLBACK_MODEL`, `NEXT_PUBLIC_SITE_URL` |

Khai báo đầy đủ ý nghĩa từng biến trong `README.md` mục 5. Không ghi giá trị thật vào Git; chỉ `.env.example` được theo dõi.

Giới hạn tần suất tập trung cấu hình trong Vercel Firewall Dashboard. Không cài Redis hay Upstash.

## 3. Cơ sở dữ liệu

- Dùng `drizzle-kit generate` và đọc file SQL trước khi áp dụng.
- Không chạy `drizzle-kit push`, `drizzle-kit drop` hoặc `drizzle-kit migrate` lên database production khi chưa được chủ dự án duyệt.
- Schema gồm `5` bảng: `scan_cases`, `case_iocs`, `fraud_rules`, `historical_transactions`, `ops_audit_logs`.

## 4. Chuẩn bị trình diễn

1. Mở `/workspace`, đăng nhập bằng mã `OPS_ACCESS_CODE`, bấm **Nạp Seed (65 GD + 3 Rule)**. Seed nạp `65` giao dịch lịch sử (`50` sạch, `15` lừa đảo) và `3` luật khởi tạo.
2. Nếu đã tập dượt kịch bản uy tín IOC, bấm Archive cho luật chặn tài khoản `MB · ****6655` để bắt đầu từ trạng thái sạch (xem `docs/DEMO_SCRIPT.md`).
3. Tạo `3` ca leo thang để Entity Graph hiện `CAMPAIGN-1` và bản tóm tắt AI.
4. Kiểm tra `GET /api/health` (liveness). Với `?deep=1` trên production, gửi header `x-health-token`.
5. Kiểm tra giao diện mobile `390px` ở cả hai màn hình.

## 5. Giới hạn đã biết

Công bố đầy đủ tại `docs/EVAL_REPORT.md` mục 5. Tóm tắt:

- Ngưỡng ngữ nghĩa `0.90` chỉ cao hơn cosine lớn nhất của `29` ca sạch hiệu chuẩn một khoảng `0.0022`.
- Khi cả hai model Gemini lỗi, tín hiệu ngữ nghĩa không còn tác dụng (ví dụ ca `HARD-03`).
- Kết quả ảnh được đo với prompt ở phiên bản ban đầu, chưa đo lại.
- `GEMINI_DAILY_CAP` mới được kiểm tra giá trị, runtime chưa cưỡng chế.

## 6. Lệnh tiếp theo

Chỉ chạy sau khi chủ dự án duyệt các thay đổi đang chờ trên `main`:

```powershell
git push origin main
```
