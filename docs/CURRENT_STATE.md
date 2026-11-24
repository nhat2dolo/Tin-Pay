# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-11-24`
- **Current Phase:** `Slice 0.5 Hardened & Git-Clean (11/11 PASS) — Ready to Commit & Start Slice 1`
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`** (Feature Freeze `2026-11-30`), Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`, `npm 11.12.1`; PowerShell ExecutionPolicy blocks `npm.ps1`/`npx.ps1` so **always execute `npm.cmd` and `npx.cmd`**. Docker Desktop daemon was offline during Slice 0/0.5; DB paths tested offline via `idle_skipped` (`200`), `unconfigured` (`200`), `unauthorized` (`401`), and `unreachable` (`503`).

## 1. Verified Progress
- `[IMPLEMENTED]` Khóa đề bài chính thức & định vị cạnh tranh của **`Tin Pay` (`VI | EN`)** trong [`docs/CONTEST_SPEC_INTAKE.md`](docs/CONTEST_SPEC_INTAKE.md).
- `[IMPLEMENTED]` Khóa **`ADR-002`** trong [`docs/DECISIONS.md`](docs/DECISIONS.md) kèm 4 ràng buộc production.
- `[IMPLEMENTED]` Soạn sẵn bản phân công cho 2 thành viên non-tech trong [`docs/TEAM_BRIEF_TINPAY.md`](docs/TEAM_BRIEF_TINPAY.md) và cập nhật kê khai **Điều 12 & 28** trong [`README.md`](README.md) (bổ sung `lucide-react`, `ESLint & eslint-config-next`, cập nhật trạng thái Slice 0 PASS).
- `[IMPLEMENTED]` **Slice 0 + Slice 0.5 Hardening (`11/11` tests PASS):**
  - Root configs & Git hygiene: `package.json`, `package-lock.json`, `tsconfig.json` (include `**/*.mts`), `next.config.ts` (security headers), `postcss.config.mjs`, `eslint.config.mjs` (ESLint 9 Flat Config), `vitest.config.mts` (0 CJS warning), `drizzle.config.ts`, `docker-compose.yml`, `.env.example` (có `HEALTHCHECK_TOKEN`), `.gitignore` (thêm `*.tsbuildinfo`, `next-env.d.ts`), đã untrack `.opencode/rate-limit-fallback.json` khỏi Git index (`git rm --cached`, file cục bộ vẫn giữ nguyên).
  - Locked compatible versions (`0` peer conflicts): `next@^16.4.6`, `react@^19.3.1`, `typescript@^5.9.3`, `eslint@^9.39.5`, `zod@^4.6.7`, `drizzle-orm@^0.45.4`, `@neondatabase/serverless@^1.2.1`, `pg@^8.23.1`, `zxing-wasm@^3.1.7`, `@xyflow/react@^13.0.2`, `@google/genai@^3.6.1`, `lucide-react@^1.78.0`, `vitest@^5.1.1`.
  - Core libs: `src/lib/env.ts` (Zod fail-closed env + `HEALTHCHECK_TOKEN`), `src/lib/db/schema.ts`, `src/lib/db/client.ts` (`AppDb = Omit<..., "transaction">` cấm `.transaction()` ở compile-time; `AbortController` qua `fetchOptions.signal` cho `neon-http`; tái sử dụng bounded `pg.Pool` cho default URL), `src/lib/i18n/` (`VI | EN` parity + `useSyncExternalStore`), `src/components/app-header.tsx` (đồng bộ `<html lang>` sau F5 qua `useEffect`).
  - API & UI Shell: `src/app/api/health/route.ts` (liveness mặc định `idle_skipped` không đánh thức Neon; `?deep=1` chạy `SELECT 1` và bắt buộc `x-health-token` timing-safe khi `NODE_ENV=production`), `src/components/home-shell.tsx` (`/`), `src/components/workspace-shell.tsx` (`/workspace`), `tests/slice0_smoke.test.ts` (`11/11 PASS`).
- `[VERIFIED FACT]` **Verify Gate Slice 0.5 (`2026-11-24`):**
  - `npm.cmd run lint`: `0` errors / `0` warnings.
  - `npx.cmd tsc --noEmit`: `0` errors.
  - `npm.cmd test`: `1` file, `11/11 PASS` (`tests/slice0_smoke.test.ts`, `0` Vite warnings).
  - `npm.cmd run build`: Next.js `16.4.6` Turbopack build PASS (`/`, `/workspace`, `/api/health`).
  - `git ls-files .opencode`: rỗng; `gitleaks detect --source . -v`: `0` leaks found.
- `[MISSING — NEXT]` **Commit mốc Slice 0/0.5**, sau đó triển khai **Slice 1**: Schema 4 bảng chuẩn hóa (`scan_cases`, `case_iocs` với `entity_key` HMAC-SHA256 + `entity_display` masked, `fraud_rules`, `historical_transactions`) + 5 module pure TS trong `src/lib/core/` (`vietqr.ts`, `url-forensics.ts`, `prompt-guard.ts`, `rule-engine.ts`, `backtest.ts`).

## 2. Next Actions (Slice 1)
1. **Commit mốc Slice 0 sạch** trước khi bắt đầu sửa code Slice 1 (`git commit -m "feat(slice0): initialize Tin Pay walking skeleton and hardening gate"`).
2. **Slice 1 (DB Schema 4 bảng + Lõi Tầng 1 Deterministic + Historical Backtest):**
   - Định nghĩa 4 bảng chuẩn hóa trong `src/lib/db/schema.ts` và chạy `npm.cmd run db:generate` (CHỈ `generate`, KHÔNG `push/drop/migrate` khi chưa được duyệt).
   - Triển khai `src/lib/core/{vietqr,url-forensics,prompt-guard,rule-engine,backtest}.ts` (lưu ý API Zod v4: `.issues`, `z.record(k, v)`, không dùng `.transaction()`).
   - Viết `tests/slice1_core.test.ts` đạt `>= 30` assertions tích lũy (`Slice 0 + Slice 1`) PASS 100%.
3. **Verify Gate Slice 1:** `npm.cmd run lint && npx.cmd tsc --noEmit && npm.cmd test && npm.cmd run build` PASS 100%.
