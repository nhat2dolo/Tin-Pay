# AGENTS.md — MoMo Tech Contest 2026 (Rapid Execution & Zero-Hallucination Standard)

## 1. Project Identity & Hard Deadlines
- **Competition:** MoMo Tech Contest 2026 (`Imagine The Future Workspace`)
- **Prompt Release:** `2026-11-20 10:00` (UTC+7)
- **Submission Deadline:** `2026-12-03 23:59:59` (UTC+7)
- **Grand Finals (Top 5):** `2026-12-11` (Keep live deployed demo active through `2026-12-11` per Điều 12 & 28)

## 2. Boot & Cross-Tool Continuity Protocol (Antigravity CLI & OpenCode CLI)
1. **Start of Session:** Always read `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/HANDOFF.md`, `docs/DECISIONS.md`, and `docs/ARCHITECTURE_MAP.md` before proposing or editing any code.
2. **Vertical-Slice Execution:** Implement one vertical slice at a time (`Slice 1 -> Slice 2 -> ...`). Every slice must run cumulative automated checks before moving to the next slice.
3. **Adversarial Review Gate:** Before marking a slice `DONE`, run a fresh-context Critic review (preferably across a different model family: `Gemini 4` <-> `Claude Opus/Sonnet 5.5` <-> `GPT-OSS 120B`) against raw `git diff` and raw test output.
4. **End of Session / Quota Failover:** Update `docs/CURRENT_STATE.md` and `docs/HANDOFF.md` with exact passing test counts (`X/Y PASS`) and the single next command so either `agy` or `opencode` can resume seamlessly.

## 3. Compliance & Security Guardrails (MoMo Điều 12 & 28 + Zero-Leak)
- **Mandatory Disclosure:** Every pre-existing template, library, UI kit, binary, or utility reused in this repo MUST be logged immediately under `## 2. Pre-Existing Assets & Open-Source Disclosure (Điều 12 & 28)` in `README.md`.
- **AI Tooling Log:** Keep `## 3. AI Tools & Models Used (Điều 12 & 28)` in `README.md` accurate at all times.
- **Zero-Leak:** Never read, print, or commit `.env`, API keys, tokens, or credentials. Only `.env.example` is tracked in Git.
- **Neon Production DB Guard:** NEVER run `drizzle-kit push`, `drizzle-kit drop`, or `drizzle-kit migrate` against a remote/production `DATABASE_URL` without explicit user approval. Always use `drizzle-kit generate` and inspect SQL first.
- **Forbidden Tools on Repo:** Do NOT run ad-supported telemetry agents (such as Freebuff) on competition source code.

## 4. Standard Commands (Locked for Windows Node v24.15.0 + Next.js Stack)
- **Status & Diff:** `git status --short` / `git diff`
- **Dev & Verification (Windows PowerShell requires `.cmd`):** `npm.cmd run lint`, `npm.cmd test`, `npm.cmd run build`, `npx.cmd tsc --noEmit`
- **Secret Scan:** `gitleaks detect --source . -v`

## 5. Hard Technical Invariants & Version Traps (DO NOT VIOLATE)
- **DB Driver (`AppDb`, `src/lib/db/client.ts`):** `AppDb = Omit<NeonHttpDatabase<typeof schema> | NodePgDatabase<typeof schema>, "transaction">`. **FORBIDDEN** to call `.transaction()` because `@neondatabase/serverless` HTTP driver throws at runtime on interactive transactions.
- **Zod v4 (`zod@^4.6.7`):** Read validation failures from `parsed.error.issues` (NEVER `.errors`). When generating JSON Schema via `z.toJSONSchema()`, strip `$schema`. Use `z.array(z.string()).min(3).max(3)` (NEVER `z.tuple()`, which emits `"items": false` rejected by Gemini Structured Output).
- **`@xyflow/react` v13 (`13.0.3`):** Use `forceColorMode="light"` (NEVER v12's `colorMode`), and lazy-load `EntityGraphPanel` via `next/dynamic(..., { ssr: false })`.
- **Self-Hosted WASM & CSP (`public/wasm/zxing_reader.wasm`):** Zero jsDelivr CDN dependency. `Content-Security-Policy` in `next.config.ts` MUST retain `'wasm-unsafe-eval'` in `script-src` and `worker-src 'self' blob:`.
- **Zero Server-RAM Cache + Safety Floors:** Never cache `fraud_rules` in server memory (always query Postgres directly). Preserve **Monotonic Safety Floor** in `mergeTier1WithAi()` (AI cannot downgrade verdict below Tier 1 floor) and **Image-Only Fallback Floor** (`buildFallbackOutput()` enforces `>= WARN (30)` when an image is uploaded and Gemini fails).
- **Production Auth & Anti-Bloat:** Production requires `IOC_HMAC_SECRET`, `OPS_ACCESS_CODE` (recommended to separate `OPS_SESSION_SECRET`), and `HEALTHCHECK_TOKEN`. Do NOT install Redis, Upstash, or external IDS; configure shared production rate-limiting in the Vercel Firewall Dashboard.
- **Windows PowerShell & Vitest Config:** Always execute `npm.cmd` and `npx.cmd` in Windows PowerShell (`Node v24.15.0`); test configuration is `vitest.config.mts`.
