# ARCHITECTURAL DECISIONS (ADR) — MoMo Tech Contest 2026

## ADR-001: Tuân thủ Điều 12 & 28 Thể lệ và Chống Ảo Giác Đa-Model (2026-11-15)
- **Bối cảnh:** Thời gian làm bài chỉ kéo dài 13 ngày (`20/11/2026 10:00` -> `03/12/2026 23:59:59`), yêu cầu sản phẩm thực chạy, duy trì live demo đến `11/12/2026` và minh bạch hóa tài sản có sẵn / công cụ AI.
- **Quyết định:**
  1. Không sử dụng Freebuff hoặc công cụ AI có điều khoản thu thập mã nguồn cho quảng cáo/huấn luyện.
  2. Mọi lát cắt dọc (Vertical Slice) đều phải đi qua kiểm thử tự động và rà soát đối kháng khác họ model (`Gemini 4` <-> `Claude 5.5` / `GPT-OSS 120B`).
  3. Kê khai tức thời mọi boilerplate/thư viện dựng sẵn vào `README.md`.
