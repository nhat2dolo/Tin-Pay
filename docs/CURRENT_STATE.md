# CURRENT STATE — Tin Pay (MoMo Tech Contest 2026)

- **Last Updated:** `2026-12-02`
- **Current Phase:** `Slice 0 -> Slice 5 Hardening Patch + Docs Sync Verified (110/110 PASS, 74/74 Tier 1 Eval 100%/0% FPR, Live Demo https://tin-pay.vercel.app/) — Ready for User Review & Commit`
- **Live Demo URL:** `https://tin-pay.vercel.app/` (duy trì liên tục qua chung kết **`2026-12-11`**).
- **Hard Deadlines:** Submission **`2026-12-03 23:59:59`**, Grand Finals **`2026-12-11`**.
- **Environment Constraints (`[VERIFIED FACT]`):** Windows 11, `Node v24.15.0`, `npm 11.12.1`; PowerShell ExecutionPolicy blocks `npm.ps1`/`npx.ps1` so **always execute `npm.cmd` and `npx.cmd`**. Local `.env` is never read/printed/committed per Zero-Leak.

## 1. Verified Progress
- `[IMPLEMENTED]` **Slice 0 → Slice 4A.2 (`92/92` tests, committed at `fbaf8ea`).**
- `[IMPLEMENTED]` **Slice 4B — Pre-Deploy Readiness (`+3` tests -> `95/95`, committed):**
  - Branding SVG/PNG icons & OpenGraph/Twitter previews (`icon.svg`, `apple-icon.tsx`, `opengraph-image.tsx`, `twitter-image.tsx`, `metadataBase` + `openGraph.url: "/"` in `src/app/layout.tsx`), Vercel Singapore config (`vercel.json` `sin1`), 4 Tier 1 accuracy micro-fixes, 74-case CSV harness (`eval-golden-40.csv` + `eval-holdout-34.csv`), `scripts/eval-golden.ts`, and `tests/slice4_eval_and_meta.test.ts`.
- `[IMPLEMENTED]` **Slice 4B.2 — Multi-Passcode & Ops Audit Trail (`+1` test -> `96/96`, committed at `8604de4`):**
  - Multi-passcode `label:code` constant-time matching (`parseOpsPasscodeEntries`, `matchOpsPasscode`, server-enforced `session.sub` anti-spoofing), `hashAuditIp()`, `isAllowedOpsWebhookUrl()` (Zero-SSRF Discord webhook via `after()`), and 5th PostgreSQL table `ops_audit_logs` (`drizzle/0001_wakeful_roland_deschain.sql`) + `recordOpsAuditLog()`.
- `[IMPLEMENTED]` **Slice 5 Hardening Patch (`tinpay-hardening-2026-12-01.patch`, `+14` tests -> `110/110 PASS`, uncommitted working tree):**
  - **Rule Safety Rails (`src/lib/core/rule-safety.ts`, `src/app/api/workspace/rules/approve/route.ts`, `src/lib/db/seed-data.ts`, UI errors in `workspace-shell.tsx` & `rule-backtest-panel.tsx`):** `checkRuleSafety()` + `maxActionForPattern()` enforce server-side guards (`RULE_TOO_BROAD`, `OFFICIAL_DOMAIN_PROTECTED`, `KEYWORD_MATCHES_OFFICIAL_DOMAIN`, `PATTERN_VALUE_TOO_GENERIC`, `SCAM_PATTERN_NOT_ENFORCEABLE`, `ACTION_TOO_STRICT_FOR_PATTERN` capping `bank_bin <= WARN`, `scam_pattern <= COOLING_OFF`). Seed dataset expanded from `35` to **`65` transactions** (`50` clean + `15` scams), and approve guard tightens to `backtest.falsePositives > 0`.
  - **Wallet & EMVCo QR Classification (`src/lib/core/wallet-qr.ts`, `src/lib/core/rule-engine.ts`):** Added `parseWalletPipeQr()` (`2|99|<phone>|...|transfer_myqr` -> `phone` IOC masked, amount mismatch checked, zero CRC penalty); separated tampered EMVCo (`0002*` invalid CRC -> `+45`), `NON_NAPAS_EMVCO_QR` (`8`), and `NON_PAYMENT_QR_PAYLOAD` (`15` unless prompt injection -> `+45`).
  - **5 New VN Scam Typologies, Obfuscation Defense & False-Positive Calibration (`src/lib/core/rule-engine.ts`, `src/lib/core/url-forensics.ts`, `src/lib/core/gemini-analyzer.ts`):** Added `OTP_CREDENTIAL_REQUEST` (with `hasUnnegatedMatch()` negation window), `INVESTMENT_GUARANTEED_RETURN`, `LOAN_ADVANCE_FEE`, `PRIZE_FEE_SCAM`, `MULE_ACCOUNT_RENTAL` + bilingual `REVERSE_QUESTIONS`, `deobfuscateFolded()` parallel variant matching (`c.o.n.g a.n`, `kh0an t4m giu`), `KNOWN_BENIGN_VN_DOMAINS` + Levenshtein `maxDist = 2` tightened to `len >= 10`, Gemini consistency floor (`ALLOW` + category/tactics or `injectionAttemptDetected` raises floor to `WARN`, never lowers), and honest fallback copy when Tier 2 AI is unavailable.
  - **Persistence-Only Name Masking & Email Masking (`src/lib/core/prompt-guard.ts`, `src/app/api/analyze/route.ts`):** Added `maskEmail()`, `looksLikeVndAmount()` (preserving round VND amounts from STK over-masking), and `maskPersonName()` applied **only to `persistedEvidenceBundle`** (`vietqr.merchantName` & `aiSummary.extractedRecipientName`) while returning full names to Surface 1 so the payer can verify the recipient.
  - **Tooling & Docs Sync (`package.json`, `.env.example`, `README.md`, `docs/DECISIONS.md` `ADR-005`):** Installed `tsx@^4.21.0` (`devDependencies`, MIT), added `"eval": "tsx scripts/eval-golden.ts"`, removed example passwords from `.env.example` & `README.md`, disclosed compressed screenshot/text upload to Google Gemini API, logged public GitHub architectural reference repos + licenses under Điều 12 & 28, and updated all counts to `5` PostgreSQL tables, `65` seed transactions (`50` clean + `15` scam), and `110` tests.

## 2. Verified Gate Outputs (`2026-12-02`) (`[VERIFIED FACT]`)
- `npm.cmd run lint`: PASS (`0` errors, `0` warnings).
- `npx.cmd tsc --noEmit`: PASS (`0` errors).
- `npm.cmd test`: **`6` files, `110/110 PASS`** (`slice0_smoke`: `12`, `slice1_core`: `49`, `slice2_analyze`: `21`, `slice3_workspace`: `11`, `slice4_eval_and_meta`: `3`, `slice5_hardening`: `14`, `1.89s`).
- `npm.cmd run eval -- --mode=tier1 --dataset=all`:
  - **Golden (`n=40`):** `TP=25 | FP=0 | TN=15 | FN=0` (`Precision=100.0%`, `Recall=100.0%`, `FPR=0.0%`, `F1=100.0%`, `tier1Ms p50=0.71ms p95=1.82ms`).
  - **Holdout (`n=34`):** `TP=20 | FP=0 | TN=14 | FN=0` (`Precision=100.0%`, `Recall=100.0%`, `FPR=0.0%`, `F1=100.0%`, `tier1Ms p50=0.16ms p95=0.80ms`).
  - **Combined (`n=74`):** `TP=45 | FP=0 | TN=29 | FN=0` (`Precision=100.0%`, `Recall=100.0%`, `FPR=0.0%`, `F1=100.0%`, `tier1Ms p50=0.46ms p95=1.19ms`).
- `npm.cmd run build`: PASS (`Next.js 16.4.6` Turbopack, `8/8` static routes including `/icon.svg`, `/apple-icon`, `/opengraph-image`, `/twitter-image`).

## 3. Next Actions
1. Review `git status --short` and `git diff`, then commit the Slice 5 Hardening + Docs Sync changes when ready.
2. Verify Neon Production (`5` tables migrated via reviewed `drizzle/0000_*.sql` & `drizzle/0001_wakeful_roland_deschain.sql`), live endpoints on `https://tin-pay.vercel.app/`, and Vercel Firewall rate-limiting before `2026-12-03 23:59:59`.
