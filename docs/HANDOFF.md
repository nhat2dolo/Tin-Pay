# SESSION HANDOFF — Tin Pay (MoMo Tech Contest 2026)

- **Session Date:** `2026-12-03` (Wave 3 — benchmark & docs, không thêm tính năng)
- **Workspace:** `C:\Users\NC\Projects\momo-tech-2026` (`main`, base `845c549`)
- **Live Production URL:** `https://tin-pay.vercel.app/` (maintain through Grand Finals `2026-12-11`)
- **Agent / Model:** Kiro CLI, `claude-opus-5.5`

## Completed (Wave 3)
- **Bước 1 — Corpus embedding thật:** `npx.cmd tsx --env-file=.env scripts/build-scam-embeddings.ts` → `src/lib/core/scam-corpus.json`: `version 1`, `gemini-embedding-001`, `dim 768`, `45` entry (`25` `EVAL-*` + `20` `HOLD-*`), `95,271` bytes (< `409,600`), `0` ID `HARD-*`/`IMG-*`. PASS.
- **Bước 2 — 4 benchmark (tuần tự, mỗi lệnh 1 lần, không chạy lại):**
  - `docs/eval/ablation-tier1-all4.json` — Tier 1, 134 ca: `TP 59 / FP 0 / TN 47 / FN 28`.
  - `docs/eval/ablation-tier1-embed-hard.json` — `semanticMatcher: "loaded"`, hard: `TP 30 / FP 7 / TN 3 / FN 0`. Recall tăng nhưng **FPR không giữ được `0%`** (`7/10`).
  - `docs/eval/ablation-hybrid-hard.json` — hard: `TP 30 / FP 7 / TN 3 / FN 0`, exact `21/40`, `tier2` live `38` / fallback `2` / `rateLimitedAfterRetries 0` / retries `0`.
  - `docs/eval/ablation-hybrid-images.json` — ảnh: `TP 12 / FP 2 / TN 6 / FN 0`, `tier2` live `18` / fallback `2` / `rateLimitedAfterRetries 0` / retries `0`. `IMG-10`, `IMG-11`, `IMG-12` đều `BLOCK` (90/95/95) với Gemini live. Nhãn `(demo)` không gây FN.
  - Fallback trong cả 2 lần chạy hybrid là `503 provider_error` + `fallback_timeout`, không phải `429`, nên không đủ điều kiện chạy lại.
  - Quét JSON: `0` secret pattern, `0` chuỗi > 40 ký tự, `0` nội dung chat thô.
- **Bước 3:** `docs/EVAL_REPORT.md` (ablation, ảnh/injection, 134 ca, lỗi & giới hạn, 5 bullet Slide 7).
- **Bước 4:** `README.md` (180 tests/12 files, corpus, 134 ca, Partner API, NDJSON, Action Card, TTS, Easy-Read, MoMo/ZaloPay, Campaign Brief, IOC Reputation, env `PARTNER_API_KEY`/`GEMINI_DAILY_CAP` ghi chú trung thực, license cột tham khảo đổi thành "Chưa xác minh / Không ghi nhận license (chỉ tham khảo kiến trúc, 0 sao chép mã)", thêm Kiro CLI + `gemini-embedding-001` vào mục AI), `docs/DECISIONS.md` (`ADR-006`), `docs/ARCHITECTURE_MAP.md` (12 endpoints, module mới, seed `65`), `docs/CURRENT_STATE.md`, `docs/HANDOFF.md`.

## Verification (`2026-12-03`, Windows `.cmd`)
- `npm.cmd run lint`: PASS (exit `0`).
- `npx.cmd tsc --noEmit`: PASS (exit `0`).
- `npm.cmd test`: **PASS — `12` files, `180/180`**.
- `npm.cmd run build`: PASS (`8/8` static pages, `12` API routes).

## Decision Needed Before Push
Sau khi push, `/api/analyze` trên production sẽ dùng corpus `45` entry với `SEMANTIC_SIMILARITY_FLOOR = 0.72`. Benchmark tập mù cho thấy `7/10` ca sạch khó bị nâng lên `WARN`, và Gemini không hạ được vì Monotonic Safety Floor. Chọn một trong ba: (a) push nguyên trạng; (b) push với corpus rỗng trên production; (c) hiệu chỉnh ngưỡng trên dữ liệu không mù (golden/holdout clean) rồi chạy lại `hard-40` đúng một lần. Không hiệu chỉnh bằng `hard-40`.

## Wave 4 Checklist (trước `18:00`)
- [ ] Quyết định ở trên → `git push origin main` → xác nhận Vercel deploy xanh.
- [ ] Seed 3 ca leo thang live để Entity Graph hiện `CAMPAIGN-1` + `Brief AI`.
- [ ] Test mobile `390px`.
- [ ] Slide `<= 10` trang (Slide 7: `docs/EVAL_REPORT.md` mục 6).
- [ ] HDSD `<= 1` trang.
- [ ] Video `<= 3` phút.
- [ ] `gitleaks detect --source . -v`.
- [ ] `git archive` → `.zip`.

## Single Next Command
```powershell
git show --stat HEAD
```
