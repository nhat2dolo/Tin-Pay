# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-12-03` (sau Wave 3 `v2` + Brand/UI polish)
- **Current Phase:** `Wave 3 v2 + Brand/UI polish DONE locally (MoMo pink theme, TinPay dual-card logo & favicon, demo/sandbox pills removed, 181/181 PASS, gitleaks 0 leaks). Commit trên main, CHƯA push. Sẵn sàng git push origin main + đóng băng code cho Wave 4 sau khi user duyệt.`
- **Live Demo URL:** `https://tin-pay.vercel.app/` (duy trì liên tục qua chung kết **`2026-12-11`**).
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`**, Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`; PowerShell ExecutionPolicy chặn `npm.ps1`/`npx.ps1` nên **luôn dùng `npm.cmd` và `npx.cmd`**. `.env` không bao giờ được đọc/in/commit; CLI cần key chỉ nạp qua `tsx --env-file=.env`. Lưu ý: `tsx -e` qua `npx.cmd` cắt chuỗi ở dòng xuống dòng đầu tiên, nên code inline phải gộp thành 1 dòng.

## 1. Verified Progress
- `[IMPLEMENTED]` **Slice 0 → Slice 5 Hardening** (`110/110`, commit `f93c30c`). Chi tiết: `docs/DECISIONS.md` `ADR-001` → `ADR-005`.
- `[IMPLEMENTED]` **Wave 1** (merge `5030b1b`, `7798e02`): IOC Reputation `30` ngày trần `79`, AI Campaign Brief, QR ví MoMo/ZaloPay + Partner API `POST /api/v1/check`.
- `[IMPLEMENTED]` **Wave 2** (merge `9b1c3c5`, `8190367`, `cc2c0fe`, fix `845c549`): Semantic Script Matcher `768d` int8 + gom cụm `256d`, `eval-hard-40` + `20` ảnh PNG + harness ablation, NDJSON 2 pha `?stream=1` + Action Card + TTS + Easy-Read.
- `[IMPLEMENTED]` **Wave 3 `v1`** (commit `c33170f`): corpus thật `45` entry (`95,271` bytes, `0` ID `HARD-*`/`IMG-*`), 4 benchmark, `docs/EVAL_REPORT.md`, đồng bộ tài liệu. Phát hiện FPR `7/10` trên `hard-40`.
- `[IMPLEMENTED]` **Wave 3 `v2`** (commit local trên `main`, chưa push):
  - Hiệu chuẩn trên 29 ca sạch golden + holdout: `maxCleanSim 0.8978`, `p95CleanSim 0.8975` → `SEMANTIC_SIMILARITY_FLOOR 0.90`, `SEMANTIC_SIMILARITY_CEILING 0.97`.
  - RAG Advisory: `/api/analyze` không còn gọi `applySemanticMatch()`; kịch bản vượt floor đi vào prompt Gemini dưới dạng `semanticRagHints`; `similarScripts` chỉ trả về / hiển thị khi verdict khác `ALLOW`. JSON ngữ cảnh prompt escape `<` `>` `&`.
  - Harness `--mode=hybrid` khớp production (`retrieveSimilarScriptsForEval`), ghi thêm `ragHintCount` / `ragTopSimilarity`.
  - Chạy lại đúng 2 lệnh `hard-40` (`tier1_embed`, `hybrid`); Demo #5 sạch kiểm chứng `ALLOW`.
- `[IMPLEMENTED]` **Brand/UI polish** (commit local trên `main`, chưa push; không đổi logic nghiệp vụ, API, schema hay eval):
  - Logo TinPay 2 thẻ nghiêng: `public/brand/tinpay-mark.png` (256×256) + `src/app/icon.png` (64×64 favicon), nền trong suốt, cắt bỏ chữ; xóa `src/app/icon.svg`. `apple-icon.tsx` / `opengraph-image.tsx` (và `twitter-image.tsx` dùng lại) vẽ lại bằng SVG 2 thẻ, bảng màu `#A50064 → #D82D8B → #FF6B7A`.
  - Header dùng logo mới + dải accent hồng; gỡ pill `heroBadge` / `sliceTag` / `workspace.badge`, banner Sandbox, nút mở workspace ở hero, pill `SANDBOX` ở khung xác nhận chuyển khoản. Đổi chữ VI/EN sang chuẩn thành phẩm (`Lá chắn Thanh toán`, `Trung tâm Fraud Ops`, ...); xóa key từ điển không còn dùng (`heroBadge`, `sandboxBanner`, `status.*`, `workspace.badge`, ...).
  - Nút chính và tab đang chọn chuyển từ `bg-slate-900` sang hồng MoMo; nền trang `#fff8fb`, bóng đổ và vòng focus hồng nhẹ; giữ nguyên 4 màu verdict và `forceColorMode="light"`.
  - `docs/PARTNER_API.md` đổi ví dụ `wrong-key` → `<INVALID_TEST_KEY>`; thêm `.gitleaksignore` cho 1 fingerprint false-positive lịch sử (`48d4c81`).

## 2. Verified Gate Outputs (`2026-12-03`, sau `v2`) (`[VERIFIED FACT]`)
- `npm.cmd run lint`: PASS (exit `0`).
- `npx.cmd tsc --noEmit`: PASS (exit `0`).
- `npm.cmd test`: **`12` files, `181/181 PASS`** (`slice0_smoke` 12, `slice1_core` 49, `slice2_analyze` 21, `slice3_workspace` 11, `slice4_eval_and_meta` 3, `slice5_hardening` 14, `slice5a_reputation` 9, `slice5b_embedding` 13, `slice5c_campaign_brief` 4, `slice5d_eval_suite` 21, `slice5e_ux_stream` 5, `slice5f_momo_partner` 19).
- `npm.cmd run build`: PASS (`8/8` static pages, `12` API routes, favicon `/icon.png`).
- `gitleaks detect --source . -v`: PASS (`0` leaks, `22` commits trước commit Brand/UI).

## 3. Kết quả đánh giá (`docs/EVAL_REPORT.md`)
- **Tier 1 trên `134` ca (không đổi):** `TP 59 | FP 0 | TN 47 | FN 28`; Precision `59/59` [`93.9–100%`], FPR `0/47` [`0–7.6%`], Recall `67.8%`.
- **`hard-40` `v1` → `v2`:**
  - Tier 1 + Embed: Recall `30/30` → `16/30` (53.3%), FPR `7/10` → **`0/10`**.
  - Hybrid: Recall `30/30` → **`27/30` (90.0%, CI `74.4–96.5%`)**, FPR `7/10` → **`0/10`** (CI `0–27.8%`), Exact 4-Level `21/40` → `18/40`. `tier2`: live `37`, fallback `3`, `rateLimitedAfterRetries 0`. FN `v2`: `HARD-03` (cả 2 model lỗi), `HARD-18`, `HARD-22`.
- **Ảnh (`n=20`, đo ở `v1`, không chạy lại):** Hybrid Recall `12/12`, FPR `2/8` (cả 2 do fallback); `IMG-10/11/12` đều `BLOCK`.
- **Demo #5 `clean-lunch-split`:** `ALLOW` (5), top cosine `0.8485` < floor, `0` RAG hint, Gemini primary live.

## 4. Next Actions — Wave 4 (trước `18:00`, `2026-12-03`)
1. User duyệt commit `v2` → `git push origin main` → xác nhận Vercel deploy xanh. Từ đây đóng băng code.
2. Seed 3 ca leo thang live trên production để Entity Graph hiện `CAMPAIGN-1` + `Brief AI`.
3. Test giao diện mobile `390px` (Surface 1 + Surface 2).
4. Slide `<= 10` trang (Slide 7 dùng 5 gạch đầu dòng ở `docs/EVAL_REPORT.md` mục 6).
5. HDSD `<= 1` trang.
6. Video demo `<= 3` phút.
7. `gitleaks detect --source . -v`.
8. `git archive` ra file `.zip` để nộp.
