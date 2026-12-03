# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-12-03` (sau Wave 3)
- **Current Phase:** `Wave 3 DONE locally (real 45-entry semantic corpus + 134-case 3-way ablation + docs sync, 180/180 PASS). Commit trên main, CHƯA push. Chờ quyết định deploy corpus (FPR hard 7/10) trước khi push.`
- **Live Demo URL:** `https://tin-pay.vercel.app/` (duy trì liên tục qua chung kết **`2026-12-11`**).
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`**, Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`; PowerShell ExecutionPolicy chặn `npm.ps1`/`npx.ps1` nên **luôn dùng `npm.cmd` và `npx.cmd`**. `.env` không bao giờ được đọc/in/commit; CLI cần key chỉ nạp qua `tsx --env-file=.env`.

## 1. Verified Progress
- `[IMPLEMENTED]` **Slice 0 → Slice 5 Hardening** (`110/110`, commit `f93c30c`). Chi tiết lịch sử: `docs/DECISIONS.md` `ADR-001` → `ADR-005`.
- `[IMPLEMENTED]` **Wave 1** (merge `5030b1b`, `7798e02`): IOC Reputation `30` ngày trần `79` (Slice 5a), AI Campaign Brief + drawer Surface 2 (Slice 5c), nhận diện QR ví MoMo/ZaloPay + Partner API `POST /api/v1/check` (Slice 5f).
- `[IMPLEMENTED]` **Wave 2** (merge `9b1c3c5`, `8190367`, `cc2c0fe`, fix `845c549`): Semantic Script Matcher `768d` int8 + gom cụm `256d` (Slice 5b), bộ `eval-hard-40` + `20` ảnh PNG + harness ablation 3 chế độ (Slice 5d1), NDJSON 2 pha `?stream=1` + Action Card + TTS + Easy-Read (Slice 5e).
- `[IMPLEMENTED]` **Wave 3 (`2026-12-03`, commit local trên `main`, chưa push):**
  - Sinh `src/lib/core/scam-corpus.json` thật: `version 1`, `gemini-embedding-001`, `dim 768`, **`45`** entry (`25` `EVAL-*` + `20` `HOLD-*`), **`95,271` bytes**, `0` ID `HARD-*` / `IMG-*`.
  - Chạy 4 benchmark (mỗi lệnh 1 lần, tuần tự), lưu `docs/eval/ablation-{tier1-all4, tier1-embed-hard, hybrid-hard, hybrid-images}.json`; quét tự động: `0` secret pattern, `0` nội dung chat thô.
  - Viết `docs/EVAL_REPORT.md`; đồng bộ `README.md`, `docs/DECISIONS.md` (`ADR-006`), `docs/ARCHITECTURE_MAP.md` (12 endpoints + module mới), `docs/CURRENT_STATE.md`, `docs/HANDOFF.md`.

## 2. Verified Gate Outputs (`2026-12-03`) (`[VERIFIED FACT]`)
- `npm.cmd run lint`: PASS (exit `0`).
- `npx.cmd tsc --noEmit`: PASS (exit `0`).
- `npm.cmd test`: **`12` files, `180/180 PASS`** (`slice0_smoke` 12, `slice1_core` 49, `slice2_analyze` 21, `slice3_workspace` 11, `slice4_eval_and_meta` 3, `slice5_hardening` 14, `slice5a_reputation` 9, `slice5b_embedding` 12, `slice5c_campaign_brief` 4, `slice5d_eval_suite` 21, `slice5e_ux_stream` 5, `slice5f_momo_partner` 19; `~2.4s`).
- `npm.cmd run build`: PASS (`Next.js 16.4.6`, `8/8` static pages, `12` API routes).

## 3. Kết quả đánh giá Wave 3 (`docs/EVAL_REPORT.md`, đọc từ `docs/eval/*.json`)
- **Tier 1 trên `134` ca:** `TP=59 | FP=0 | TN=47 | FN=28`; Precision `59/59` [Wilson 95% `93.9–100%`], FPR `0/47` [`0–7.6%`], Recall `59/87 = 67.8%` [`57.4–76.7%`], `tier1Ms` p95 `1.158 ms`. Golden `25/25`, holdout `20/20`, `0` FP.
- **Tập mù `hard-40`:** Tier 1 Recall `13/30 = 43.3%`, FPR `0/10`. Tier 1 + Embed và Hybrid: Recall `30/30` [`88.6–100%`] nhưng **FPR `7/10 = 70%`** [`39.7–89.2%`] (`HARD-31, 32, 33, 34, 36, 39, 40`). Exact 4-Level: `30.0%` → `45.0%` → `52.5%`. Hybrid `tier2`: live `38`, fallback `2` (`HARD-04`, `HARD-28`: `503` + timeout), `rateLimitedAfterRetries 0`.
- **Ảnh (`n=20`):** Tier 1 Recall `1/12`; Hybrid Recall `12/12` [`75.7–100%`], FPR `2/8` (`IMG-13`, `IMG-15`, cả 2 do fallback `503` + timeout kích hoạt Image-Only Fallback Floor `WARN 30`). `IMG-10/11/12` (prompt injection) đều `BLOCK` với Gemini live. `tier2`: live `18`, fallback `2`, `rateLimitedAfterRetries 0`.

## 4. Rủi ro mở (cần quyết định trước `git push`)
- `/api/analyze` dùng cùng Semantic Matcher trước Gemini. Trước Wave 3 corpus rỗng nên matcher không có tác dụng; sau khi push, production sẽ dùng corpus `45` entry với ngưỡng `0.72`, và benchmark cho thấy `7/10` ca sạch khó bị nâng lên `WARN`. `/api/v1/check` không bị ảnh hưởng.
- Lựa chọn: (a) push nguyên trạng và công khai giới hạn; (b) giữ corpus rỗng trên production (chỉ dùng cho ablation); (c) hiệu chỉnh ngưỡng trên dữ liệu không mù rồi chạy lại `hard-40` một lần (thay đổi code, ngoài phạm vi Wave 3).

## 5. Next Actions — Wave 4 (trước `18:00`, `2026-12-03`)
1. Quyết định mục 4, sau đó `git push origin main` và xác nhận Vercel deploy.
2. Seed 3 ca leo thang live trên production để Entity Graph hiện `CAMPAIGN-1` + `Brief AI`.
3. Test giao diện mobile `390px` (Surface 1 + Surface 2).
4. Slide `<= 10` trang (Slide 7 dùng 5 gạch đầu dòng ở `docs/EVAL_REPORT.md` mục 6).
5. HDSD `<= 1` trang.
6. Video demo `<= 3` phút.
7. `gitleaks detect --source . -v`.
8. `git archive` ra file `.zip` để nộp.
