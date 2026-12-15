# DHANDLY — Phase Roadmap

**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`
**Active Feature Branch:** `fix/p0-remediation-phase-1` (`88cd782ac12e8bb94e1a7b88c0d52975ae6313e0`; CI Push `49647634077`, PR `49647650982` passed)
**Main Branch:** `main` (`2b25b64`)
**Live Deployment:** `https://dhandly.vercel.app/`
**Last Updated:** 2026-12-16

---

## 1. Phase Summary & Evidence Status

| Phase | Objective | Code Status | Verification Evidence | Production Status |
|---|---|---|---|---|
| **Phase 1** | Foundational financial integrity, atomic PostgreSQL RPCs, idempotency + `payload_hash`, lease fencing, current-message tool authorization, and Geniffy customer scoping | **Implemented on branch** | Verified locally (`p0-financial-safety.test.ts` 21/21, `postgres-integration.test.ts` 6/6 on PGlite `0001`–`0008`); **reported** passing in CI PostgreSQL 16.16 (`Run #49477182629`, `Run #49569922156`), **not re-run against local TCP Postgres during this audit** (`postgres-concurrency.test.ts` 15 skipped without `TEST_DATABASE_URL`) | **Not deployed** (Vercel lacks Supabase env vars; production Supabase missing migrations `0003`–`0008`) |
| **Phase 2** | Conversational workflows (`customer_update`, `invoice_cancel`, `order_add_item`, `payment_correct`), multi-turn pronoun resolution, chat history continuity, and transient Gemini retries | **Partially Complete on branch** | Core 10-turn live Gemini + Geniffy E2E passed on synthetic local store (`efa5306`), Vitest `59 passed \| 17 skipped`, `typecheck`, `lint`, `build` pass. **However, audit found critical gaps** (Supabase path for `payment_correct` unimplemented as atomic RPC, double payment-correction over-reversal, Geniffy leak when `matchedCustomer` is null, `confirmRepeatOrder` dropping `additionalItems`, and unclosed Phase 2 items `P2-F06`–`P2-F09`) | **Not deployed** |
| **Phase 3** | Adversarial financial & conversational hardening, atomic Supabase RPCs for all remaining ERP/payment-correction mutations, strict memory/context isolation, RBAC & API hardening, and full multi-connection DB + E2E verification | **Complete (Code & CI Verified)** | Vitest `72 passed \| 19 skipped` (`postgres-integration.test.ts` 9/9 on PGlite `0001`–`0010`, `phase3-security-integrity.test.ts` 10/10), `tsc --noEmit`, `npm run lint`, and `npm run build` pass (`postgres-concurrency.test.ts` 17 skipped locally without `TEST_DATABASE_URL`, runs on CI push) | **Pending Phase 4 rollout** |
| **Phase 4** | Production readiness audit, rollout planning, database migration rollout (`0003`–`0015`), Vercel environment configuration, secret/password rotation, live browser + production smoke verification, and dependency/observability upgrades | **Audit & Code Hardening Complete (Rollout Pending)** | `DHANDLY_PHASE4_PRODUCTION_READINESS_PLAN.md`, `DHANDLY_PHASE4_PRODUCTION_READINESS_QA.md`, `DHANDLY_PHASE4_ROLLOUT_RUNBOOK.md`, `DHANDLY_PHASE4_IMPLEMENTATION_NOTES.md`, `0011`–`0015` PGlite & `/api/health` tests | **NO-GO until explicit approval & gates pass** |

---

## 2. Phase 1 — Foundational Financial Safety

- **Scope Completed:**
  - Migrations `0003_wholesale_erp_upgrade.sql` through `0006_phase1_final_closure.sql` adding `create_order_tx`, `record_payment_tx`, `correct_order_item_tx`, `create_product_return_tx`, `create_expense_tx`, `claim_chat_request_tx`, `mark_chat_request_mutated_tx`, `complete_chat_request_tx`, `fail_chat_request_tx`, `idempotency_keys.payload_hash`, and `chat_request_locks` lease fencing.
  - Current-message financial authorization guards in `src/lib/ai/authorization.ts`.
  - Customer-scoped memory tagging (`[customer:<id>]`) and server-side stripping in `src/lib/geniffy/memory.ts`.
- **Completion Criteria Status:**
  - Code + local PGlite/unit verification: **Met**.
  - Production database migration apply & Vercel deploy: **Deferred to Phase 4** (requires explicit approval).

---

## 3. Phase 2 — Conversational Workflows & Continuity

- **Scope Completed on Branch:**
  - `customer_update`, `invoice_cancel` (`0007`), `order_add_item` (`0008`), `payment_correct` (local-store + non-atomic Supabase draft), multi-turn pronoun context (`findSingleCustomerInPriorContext`), `conversations.updated_at` updates, conversation switcher UI, 30-message history window, and transient Gemini retry (`429`/`503`/`ECONNRESET`).
- **Remaining Gaps Moved to Phase 3 (Why Phase 2 Cannot Be Marked Complete for Production):**
  1. `correctPaymentAmount` Supabase path has no RPC, no idempotency, queries non-existent `customer_balances` instead of `customer_balances_v`, and does not update invoices (`P3-001`).
  2. Double correction on the same payment over-reverses `orig.amount` (`P3-002`).
  3. Geniffy memory leaks cross-customer facts when `matchedCustomer` is `null` (`P3-004`).
  4. `ChatAssistant.tsx` `handleConfirmRepeat` drops `additionalItems` (`P3-009`).
  5. Previously reported Phase 2 items `P2-F06`, `P2-F07`, `P2-F08`, `P2-F09` remain open in source code (`P3-013`).

---

## 4. Phase 3 — Adversarial Hardening, Full Transaction Safety & Security

- **Objectives (Single Implementation Batch):**
  1. **Financial & Database Atomicity:** Close all non-atomic Supabase paths (`correct_payment_tx`, `create_standalone_invoice_tx`, `create_purchase_tx`, `record_supplier_payment_tx`, `set_opening_balance_tx`, `adjust_stock_tx`) in migration `0009` and fix repeated payment correction accounting.
  2. **Customer, Order & Memory Isolation:** Eliminate cross-customer memory leakage when `targetCustomerId` is unset, tighten `findSingleCustomerInPriorContext` against cross-customer switching, fix `hasExplicitPaymentAmount` `"and"` clauses and payment questions, align OpenAI tool loop `needs_clarification` stop behavior, and fix `confirmRepeatOrder` `additionalItems` handling.
  3. **API, RBAC & Security Hardening:** Enforce `owner`/`manager`/`staff` RBAC on sensitive routes/tools, add rate limiting on `/api/chat` and mutating endpoints, fix replay side effects (`POST /api/orders`, `POST /api/payments`, `POST /api/returns`), fix HTTP status error mapping (`createOrderTransaction`), and validate duplicate customer renames on `PATCH /api/customers/[id]`.
  4. **Comprehensive Verification:** Execute full Vitest suite, PGlite migration tests (`0001`–`0009`), 3-connection PostgreSQL 16 concurrency tests (`TEST_DATABASE_URL`), live AI + Geniffy tests (`LIVE_VERIFY=true`), and browser UI verification against local Next.js server.
- **Completion Criteria for Phase 3:**
  - All P0 and P1 defects in `DHANDLY_PHASE3_PLAN.md` resolved with zero regressions.
  - All Phase 3 tests in `DHANDLY_PHASE3_QA_BACKLOG.md` executed and passing (including PostgreSQL concurrency tests against PostgreSQL 16 and live Gemini/Geniffy E2E).
  - `npm run typecheck`, `npm run lint`, and `npm run build` pass with zero errors.
  - Zero unauthorized edits to `main` or production infrastructure.

---

## 5. Phase 4 — Production Readiness Audit & Rollout Planning (Current Stage)

- **Current Status:** Audit and planning complete; **production rollout NOT executed** (NO-GO until gates pass).
- **Justified Scope & Blockers:**
  1. Apply Supabase migrations `0003` through `0015` in strict sequential order to production Supabase (`redykwktwjmqduumqyjb.supabase.co`) after backup/snapshot verification.
  2. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `GEMINI_API_KEY`, `GENIFFY_API_KEY`, `NEXT_PUBLIC_APP_URL`, and `DHANDLY_ALLOW_LOCAL_DEMO=false` on Vercel (`QA-001`).
  3. Rotate temporary demo account credentials (`QA-007`).
  4. Merge approved feature branch into `main`, deploy to Vercel, and run post-deploy synthetic smoke verification.
  5. Plan controlled upgrade of `ai@4.3.0` (`QA-008`), pin `geniffy`, and upgrade `/api/health` schema readiness checks (`P4-IMP-01`).
- **Completion Criteria for Phase 4:**
  - Production `/api/health` reports all integrations configured and schema migrations current.
  - Authenticated `/app` and `/admin` smoke tests pass on `https://dhandly.vercel.app/` with zero console/server errors.
