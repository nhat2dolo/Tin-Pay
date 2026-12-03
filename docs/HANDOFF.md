# SESSION HANDOFF — Tin Pay (MoMo Tech Contest 2026)

- **Session Date:** `2026-12-03` (Wave 3 `v2` — sửa kiến trúc Semantic Matcher sau ablation `v1`)
- **Workspace:** `C:\Users\NC\Projects\momo-tech-2026` (`main`, base `c33170f`)
- **Live Production URL:** `https://tin-pay.vercel.app/` (maintain through Grand Finals `2026-12-11`)
- **Agent / Model:** Kiro CLI, `claude-opus-5.5`

## Completed (Wave 3 `v2`)
- **Bước 1 — Hiệu chuẩn ngưỡng trên 29 ca sạch dev (golden 15 + holdout 14, không dùng `hard-40`):** `29/29` embed thành công; `minCleanSim 0.7654`, `p90 0.8809`, `p95 0.8975`, `maxCleanSim 0.8978` (top 3: `EVAL-27` 0.8978, `EVAL-29` 0.8975, `EVAL-26` 0.8809). Quy tắc: `maxCleanSim > 0.89` → `ceil2(max(0.84, p95 + 0.02)) = 0.92` → chặn trần → **floor `0.90`**, **ceiling `0.97`**. Chạy bằng `tsx -e` inline, không tạo file trong repo.
- **Bước 2 — 6 file code/test:**
  - `src/lib/core/semantic-matcher.ts`: floor `0.90`, ceiling `0.97` (các hàm giữ nguyên).
  - `src/lib/core/gemini-analyzer.ts`: `similarScripts?` trong `AnalyzeCircuitBreakerParams`, quy tắc `SEMANTIC RAG HINTS (ADVISORY ONLY)`, `semanticRagHints` (tối đa 3, `similarityPct`, snippet mask `<= 120`), escape `<` `>` `&` trong JSON ngữ cảnh.
  - `src/app/api/analyze/route.ts`: bỏ `applySemanticMatch()`; truyền `similarScripts` cho Gemini; trả `similarScripts: []` khi `ALLOW`; vẫn chạy embedding song song và lưu `semanticVector256`.
  - `src/components/shield/verdict-panel.tsx`: chỉ render `similar-scripts-card` khi `verdict !== "ALLOW"`.
  - `scripts/eval-golden.ts`: `tier1_embed` giữ `applySemanticMatch()`; `hybrid` dùng `retrieveSimilarScriptsForEval()` (có `excludeId`), không gộp vào Tier 1, ghi `ragHintCount` / `ragTopSimilarity`.
  - `tests/slice5b_embedding.test.ts`: test ramp dùng hằng số import; test tích hợp RAG (a) embed masked + `semanticVector256` + prompt có `semanticRagHints`, (b) Gemini `ALLOW 5` → `ALLOW 5` + `similarScripts: []`, (c) Gemini `COOLING_OFF 65` → `COOLING_OFF 65` + `similarScripts`.
- **Bước 3 — Chạy lại đúng 2 lệnh `hard-40` (mỗi lệnh 1 lần):**
  - `ablation-tier1-embed-hard.json`: `TP 16 / FP 0 / TN 10 / FN 14`.
  - `ablation-hybrid-hard.json`: `TP 27 / FP 0 / TN 10 / FN 3`, `tier2` live `37` / fallback `3` / `rateLimitedAfterRetries 0` / retries `0`.
  - Demo #5 `clean-lunch-split`: **`ALLOW` (5)**, `tier2_primary`, top cosine `0.8485`, `0` hint.
- **Bước 4 — Tài liệu:** `docs/EVAL_REPORT.md` (`v2` + bảng `v1 -> v2` + Demo #5 + Slide 7 mới), `docs/DECISIONS.md` (`ADR-006` mục 8), `README.md` và `docs/ARCHITECTURE_MAP.md` (gỡ mô tả floor `0.72` / FPR `7/10` đã lỗi thời, số test `181`), `docs/CURRENT_STATE.md`, `docs/HANDOFF.md`.

## Verification (`2026-12-03`, Windows `.cmd`)
- `npm.cmd run lint`: PASS (exit `0`).
- `npx.cmd tsc --noEmit`: PASS (exit `0`).
- `npm.cmd test`: **PASS — `12` files, `181/181`**.
- `npm.cmd run build`: PASS (`8/8` static pages, `12` API routes).

## Known Limitations (công khai trong EVAL_REPORT mục 5)
- Biên floor trên tập dev chỉ `0.0022`.
- Khi cả 2 model Gemini lỗi, tín hiệu ngữ nghĩa mất tác dụng (`HARD-03`).
- `hard-40` không còn mù tuyệt đối ở `v2`; ảnh chưa đo lại với prompt `v2`.

## Brand/UI Polish (`2026-12-03`, sau `v2`, commit local chưa push)
- Logo TinPay 2 thẻ nghiêng (PNG trong suốt `public/brand/tinpay-mark.png` 256×256, favicon `src/app/icon.png` 64×64) tách từ ảnh JPG do đội cung cấp bằng `System.Drawing` inline (không để lại script); xóa `src/app/icon.svg`; `apple-icon` / `opengraph-image` / `twitter-image` vẽ lại bằng SVG 2 thẻ, màu `#A50064 → #D82D8B → #FF6B7A`.
- Gỡ pill nội bộ (`heroBadge`, `sliceTag`, `workspace.badge`, `SANDBOX`), banner Sandbox, nút mở workspace ở hero; chữ VI/EN sang chuẩn thành phẩm; nút chính + tab đang chọn chuyển sang hồng MoMo, nền `#fff8fb`.
- `docs/PARTNER_API.md` đổi `wrong-key` → `<INVALID_TEST_KEY>`; `.gitleaksignore` chứa 1 fingerprint false-positive lịch sử.
- Gates: lint `0`, tsc `0`, test `12` files `181/181`, build PASS, gitleaks `0` leaks.
- Cần user xác nhận nguồn gốc ảnh logo (nếu do công cụ AI tạo, bổ sung tên công cụ vào `README.md` mục 3).

## Wave 4 Checklist (trước `18:00`)
- [ ] User duyệt → `git push origin main` → Vercel deploy xanh → đóng băng code.
- [ ] Seed 3 ca leo thang live để Entity Graph hiện `CAMPAIGN-1` + `Brief AI`.
- [ ] Test mobile `390px`.
- [ ] Slide `<= 10` trang (Slide 7: `docs/EVAL_REPORT.md` mục 6).
- [ ] HDSD `<= 1` trang.
- [ ] Video `<= 3` phút.
- [ ] `gitleaks detect --source . -v`.
- [ ] `git archive` → `.zip`.

## Single Next Command (chỉ chạy sau khi user duyệt commit `v2`)
```powershell
git push origin main
```
