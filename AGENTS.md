# AGENTS.md — MoMo Tech Contest 2026 (Tin Pay)

Project conventions for anyone, human or tool, who edits this repository.

## 1. Project Identity & Contest Dates
- **Competition:** MoMo Tech Contest 2026 (`Imagine The Future Workspace`)
- **Contest opened:** `2026-11-20 10:00` (UTC+7)
- **Submission Deadline:** `2026-12-03 23:59:59` (UTC+7)
- **Grand Finals (Top 5):** `2026-12-11` (keep the live deployed demo active through `2026-12-11` per Điều 12 & 28)

## 2. Working Agreement
1. **Before editing code:** read this file, `docs/CURRENT_STATE.md`, `docs/DECISIONS.md` and `docs/ARCHITECTURE_MAP.md`.
2. **Small, verifiable changes:** implement one feature at a time. Run lint, type-check and the full test suite before starting the next one.
3. **Independent review:** before calling a change done, have a reviewer with fresh context read the raw `git diff` and the raw test output.
4. **End of session:** update `docs/CURRENT_STATE.md` with the exact passing test counts (`X/Y PASS`) and the single next command to run.

## 3. Compliance & Security Guardrails (MoMo Điều 12 & 28 + Zero-Leak)
- **Mandatory Disclosure:** every pre-existing template, library, UI kit, binary or utility reused in this repo MUST be logged immediately in section `## 6. Kê khai tài sản, thư viện mã nguồn mở & công cụ AI (Điều 12 & 28)` of `README.md`.
- **AI Tooling Log:** keep subsection `### 6.3 Công cụ AI sử dụng (Điều 12 & 28)` of `README.md` accurate at all times.
- **Zero-Leak:** never read, print or commit `.env`, API keys, tokens or credentials. Only `.env.example` is tracked in Git.
- **Production DB Guard:** NEVER run `drizzle-kit push`, `drizzle-kit drop` or `drizzle-kit migrate` against a remote/production `DATABASE_URL` without explicit user approval. Always use `drizzle-kit generate` and inspect the SQL first.
- **Forbidden Tools on Repo:** do NOT run ad-supported or telemetry-collecting coding agents on competition source code.

## 4. Standard Commands (Windows, Node v24.15.0, Next.js stack)
- **Status & Diff:** `git status --short` / `git diff`
- **Dev & Verification (PowerShell requires `.cmd`):** `npm.cmd run lint`, `npm.cmd test`, `npm.cmd run build`, `npx.cmd tsc --noEmit`
- **Secret Scan:** `gitleaks detect --source . -v`

## 5. Hard Technical Invariants & Version Traps (DO NOT VIOLATE)
- **DB Driver (`AppDb`, `src/lib/db/client.ts`):** `AppDb = Omit<NeonHttpDatabase<typeof schema> | NodePgDatabase<typeof schema>, "transaction">`. **FORBIDDEN** to call `.transaction()` because the `@neondatabase/serverless` HTTP driver throws at runtime on interactive transactions.
- **Zod v4 (`zod@^4.6.7`):** read validation failures from `parsed.error.issues` (NEVER `.errors`). When generating JSON Schema via `z.toJSONSchema()`, strip `$schema`. Use `z.array(z.string()).min(3).max(3)` (NEVER `z.tuple()`, which emits `"items": false` and is rejected by Gemini Structured Output).
- **`@xyflow/react` v13 (`13.0.3`):** use `forceColorMode="light"` (NEVER v12's `colorMode`), and lazy-load `EntityGraphPanel` via `next/dynamic(..., { ssr: false })`.
- **Self-Hosted WASM & CSP (`public/wasm/zxing_reader.wasm`):** zero jsDelivr CDN dependency. `Content-Security-Policy` in `next.config.ts` MUST retain `'wasm-unsafe-eval'` in `script-src` and `worker-src 'self' blob:`.
- **Zero Server-RAM Cache + Safety Floors:** never cache `fraud_rules` in server memory (always query Postgres directly). Preserve the **Monotonic Safety Floor** in `mergeTier1WithAi()` (AI cannot downgrade a verdict below the Tier 1 floor) and the **Image-Only Fallback Floor** (`buildFallbackOutput()` enforces `>= WARN (30)` when an image is uploaded and Gemini fails).
- **Production Auth & Anti-Bloat:** production requires `IOC_HMAC_SECRET`, `OPS_ACCESS_CODE` (recommended: a separate `OPS_SESSION_SECRET`) and `HEALTHCHECK_TOKEN`. Do NOT install Redis, Upstash or an external IDS; configure shared production rate limiting in the Vercel Firewall Dashboard.
- **Windows PowerShell & Vitest Config:** always run `npm.cmd` and `npx.cmd` in Windows PowerShell (`Node v24.15.0`); the test configuration is `vitest.config.mts`.
