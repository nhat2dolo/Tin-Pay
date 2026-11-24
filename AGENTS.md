# AGENTS.md — MoMo Tech Contest 2026 (Rapid Execution & Zero-Hallucination Standard)

## 1. Project Identity & Hard Deadlines
- **Competition:** MoMo Tech Contest 2026 (`Imagine The Future Workspace`)
- **Prompt Release:** `2026-11-20 10:00` (UTC+7)
- **Submission Deadline:** `2026-12-03 23:59:59` (UTC+7)
- **Grand Finals (Top 5):** `2026-12-11` (Keep live deployed demo active through `2026-12-11` per Điều 12 & 28)

## 2. Boot & Cross-Tool Continuity Protocol (Antigravity CLI & OpenCode CLI)
1. **Start of Session:** Always read `AGENTS.md`, `docs/CURRENT_STATE.md`, and `docs/HANDOFF.md` before proposing or editing any code.
2. **Vertical-Slice Execution:** Implement one vertical slice at a time (`Slice 1 -> Slice 2 -> ...`). Every slice must run cumulative automated checks before moving to the next slice.
3. **Adversarial Review Gate:** Before marking a slice `DONE`, run a fresh-context Critic review (preferably across a different model family: `Gemini 4` <-> `Claude Opus/Sonnet 5.5` <-> `GPT-OSS 120B`) against raw `git diff` and raw test output.
4. **End of Session / Quota Failover:** Update `docs/CURRENT_STATE.md` and `docs/HANDOFF.md` with exact passing test counts (`X/Y PASS`) and the single next command so either `agy` or `opencode` can resume seamlessly.

## 3. Compliance & Security Guardrails (MoMo Điều 12 & 28 + Zero-Leak)
- **Mandatory Disclosure:** Every pre-existing template, library, UI kit, or utility reused in this repo MUST be logged immediately under `## Pre-Existing Assets Disclosure (Điều 12 & 28)` in `README.md`.
- **AI Tooling Log:** Keep `## AI Tools & Models Used (Điều 12 & 28)` in `README.md` accurate at all times.
- **Zero-Leak:** Never read, print, or commit `.env`, API keys, tokens, or credentials. Only `.env.example` is tracked in Git.
- **Neon Production DB Guard:** NEVER run `drizzle-kit push`, `drizzle-kit drop`, or `drizzle-kit migrate` against a remote/production `DATABASE_URL` without explicit user approval. Always use `drizzle-kit generate` and inspect SQL first.
- **Forbidden Tools on Repo:** Do NOT run ad-supported telemetry agents (such as Freebuff) on competition source code.

## 4. Standard Commands (Locked for Windows Node v24.15.0 + Next.js Stack)
- **Status & Diff:** `git status --short` / `git diff`
- **Dev & Verification (Windows PowerShell requires `.cmd`):** `npm.cmd run lint`, `npm.cmd test`, `npm.cmd run build`, `npx.cmd tsc --noEmit`
- **Secret Scan:** `gitleaks detect --source . -v`
