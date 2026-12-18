# DHANDLY — Buildathon 2026 Readiness Scorecard

**Project:** DHANDLY (`https://github.com/afrozmiddya/DHANDLY.git`)  
**Problem Statement:** Buildathon 2026 — **PS-02: Digital Khata for Neighbourhood Retail**  
**Branch / HEAD:** `fix/p0-remediation-phase-1` @ `909848f248468be038d9c7ac01495994742b7964`  
**Note:** Official numerical judging rubric weights are **UNKNOWN**; scores below are an internal engineering & product assessment.

| Evaluation Area | Score / Status | Evidence | Weakness | Improvement |
|---|---|---|---|---|
| **Problem Fit (PS-02 Digital Khata)** | **9 / 10 (Strong)** | Chat-first orders, khata, invoices, payments, returns, suppliers, PDFs (`src/lib/ai/tools.ts`, `src/components/ErpModules.tsx`) | Multilingual (`bn`/`hi`) is still future-only | Highlight English + INR/GST retail realism in demo |
| **Geniffy Integration (Selection Gate)** | **8 / 10 (Code Ready, Live Unverified)** | `geniffy@0.8.0` in `src/lib/geniffy/memory.ts` (`briefing()`, `memories.add()`, `memories.correct()`, `[customer:<id>]` isolation) | `live-ai-geniffy.test.ts` skipped locally; live Prod still on old `main` | Deploy PR #1 & record live Save->Return->Retrieve->Continue demo |
| **Database & Financial Integrity** | **9.5 / 10 (Verified)** | Live Supabase `check_schema_readiness()` returns `ready: true` (`0001`–`0015`); PGlite `10/10` | Minor Supabase advisor lints (`customer_balances_v`, `is_shop_member`) | Address advisor lints in Phase 3 post-launch |
| **Production Deployment & Ops** | **4 / 10 (Blocked)** | Live `/api/health` is on old `main`; Upstash Redis, `NEXT_PUBLIC_APP_URL`, Backup/PITR, `QA-007` unverified | PR #1 unmerged; Prod lacks `0015`/Redis health checks | Set Vercel Redis/URL env vars, rotate `QA-007`, merge PR #1 |
| **Hackathon Submission Assets** | **2 / 10 (Incomplete)** | `README.md` exists but lacks Buildathon template; `docs/slides.pdf`, `docs/architecture.png`, 3-min video missing | Missing required Buildathon submission deliverables | Build `docs/slides.pdf` (7 slides), `docs/architecture.png`, 3-min video, update `README.md` |

## Overall Hackathon & Production Readiness Verdict

**NOT READY**

- **Why:** Core engineering, database (`0001`–`0015` live in Supabase), and Geniffy (`0.8.0`) architecture are strong and competitive, **but** DHANDLY cannot be safely demonstrated or submitted until (1) Vercel Production Upstash Redis + `NEXT_PUBLIC_APP_URL` + `QA-007` rotation + PR #1 merge are completed, and (2) the required Buildathon 2026 submission assets (`docs/slides.pdf`, `docs/architecture.png`, 3-minute video, updated `README.md`, and feedback form) are created.
