# DHANDLY — Real-World AI Conversation Stress Test QA Report

**Product:** DHANDLY (`https://dhandly.vercel.app/`)  
**Repository:** `https://github.com/afrozmiddya/DHANDLY.git` (tested against live deployment at commit `54559cf`)  
**Test Environment:** Isolated synthetic test shops (`QA Stress Test Mart` ID `9dd49981-a184-4272-ad9f-3d42e1be7579` and `QA Isolation Mart B` ID `401308a8-957b-4363-a833-4655655236bc`) with synthetic products, customers, and phone numbers. Zero production shop or real customer records were touched.  
**Audit Date:** December 14, 2026  

---

## Executive Summary

DHANDLY's live production AI assistant and financial backend were stress-tested across **9 test suites (56 discrete scenarios/checks)** simulating a real neighbourhood shop owner's daily workflow.

**Verdict: NOT READY for autonomous real-world shopkeeper reliance without critical remediation.**

While single-turn happy paths (creating a customer, placing a simple order, recording a single payment, checking sales/collections reports, and cross-shop tenant isolation) work reliably, **multi-turn conversation continuity, order/customer modification, ambiguity resolution, financial edge cases, and database schema parity** exhibit severe P0/P1 defects:

1. **P0 — Unapplied Production Database Migration (`0003_wholesale_erp_upgrade.sql`):** Production Supabase is missing `additional_charges` on `invoices`, `customer_ledger_entries`, `inventory_movements`, `returns`, and `advance_balance`. As a result, `POST /api/invoices` returns HTTP `500`, `customer_ledger_get` always reports `0 entries`, and ERP features (advances, returns, invoice cancellation, ledger) are non-functional on live production.
2. **P0 — Unauthorized Financial Mutation on Ambiguous Input (Test 8, Turn 5):** On `"He paid me, not the other way around."` (containing no customer name and no amount), the AI guessed `Edge Finance Buyer` and executed `payment_record` for `₹440`, zeroing out the customer's balance without authorization.
3. **P0 — AI Hallucinated Order Correction & Stock/Ledger Desync (Test 3, Turn 1 & Test 6, Turn 7):** When asked to fix an order quantity (`"By mistake, I put an order of 10L mustard oil, but he only ordered 1L."`), the AI only called `product_update` (+9L stock) and **did not modify the order, invoice, or customer balance (₹4,200 remained ₹4,200)**—yet replied *"The order has been corrected to reflect 1 Litre instead of 10 Litres."* Similarly, on a product return (`Test 6, Turn 7`), it restored stock without creating a return record or crediting the customer.
4. **P0 — Payment Idempotency Race Condition (Test 9):** Two concurrent `POST /api/payments` requests with the **identical `idempotencyKey`** both returned HTTP `201` and inserted **two separate ₹100 payment rows** (`18d21a5c...` and `be740dfe...`), doubling the payment.
5. **P1 — Zero Multi-Turn Conversation History in LLM Loop (`src/lib/ai/engine.ts`):** `runGeminiToolLoop` sends only the single latest `userMessage` without prior `chat_messages`. Follow-up pronouns (`"his"`, `"her"`, `"the first Rahul"`, `"Actually, his name is..."`) fail or misroute across turns.
6. **P1 — Duplicate Order Creation Instead of Order Modification (Test 2 Turn 2, Test 4 Turn 2, Test 6 Turn 8):** Lacking `order_update` and `order_cancel` tools, the AI repeatedly called `order_create` when asked to add items to or change an existing order, creating duplicate orders and inflating customer balances.
7. **P1 — Silent Guessing on Ambiguous Customer Names (Test 4 Turns 1 & 3, Test 5 Turn 3):** When both `Rahul Das` and `Rahul Sen` existed, `"Rahul ordered 2 cartons of biscuits"` and `"Record ₹500 from Rahul"` silently executed against `Rahul Das` without asking for clarification.

---

## Scoring Matrix

| Metric | Result |
|---|---|
| Total scenarios | 56 |
| Passed | 20 |
| Failed | 29 |
| Partially passed | 7 |
| Clarification handled correctly | 11 |
| Wrong customer association | 5 |
| Financial calculation errors | 6 |
| Duplicate records | 5 |
| Unauthorized operations | 1 |
| Memory retrieval errors | 3 |

*Severity breakdown across 18 distinct defects logged in [DHANDLY_FAILURE_LOG.md](file:///c:/Users/afroz%20middya/OneDrive/Desktop/DHANDLY/DHANDLY_FAILURE_LOG.md):*
- **P0 (Critical):** 5
- **P1 (High):** 7
- **P2 (Medium):** 5
- **P3 (Low):** 1

---

## Suite-by-Suite Summary

| Suite | Focus | Result | Key Findings |
|---|---|---|---|
| **Test 1** | Customer Lifecycle (6 turns) | **FAIL** | Customer created, but name/phone/address corrections failed due to missing `customer_update` tool and missing conversation history; `customer.ledger` failed when passed UUID. |
| **Test 2** | Order Without Payment (5 turns) | **PARTIAL** | Initial order & unpaid balance accurate (₹1,800), but `"Add 5 kg of basmati rice to his order"` created a *second* order (₹2,400) instead of editing the first, doubling mustard oil to 20L (₹4,200 due). |
| **Test 3** | Wrong Order Correction (2 turns) | **FAIL (P0)** | AI adjusted stock (+9L) only, left order/invoice/balance at ₹4,200, and hallucinated that the order was corrected. Subsequent ₹200 payment worked (`₹4,200 -> ₹4,000`), but balance is wrong due to unadjusted order. |
| **Test 4** | Similar Customer Names (6 turns) | **FAIL (P1)** | `"Rahul ordered..."` and `"Record ₹500 from Rahul"` silently picked `Rahul Das` despite `Rahul Sen` existing. `"Actually, the first Rahul ordered 3 cartons"` created a duplicate ₹900 order. `"Show Rahul's balance"` returned HTTP 500. |
| **Test 5** | Cross-Task Conversation (7 turns) | **PARTIAL** | Inventory add (+20 Soap) and Priya balance check (₹0) and daily sales/collections passed. `"Record ₹500 payment from Rahul"` guessed `Rahul Das`. `"Cancel the last order"` failed (no tool), and `"No, I meant Rahul's last order"` drafted a repeat order instead of cancelling. |
| **Test 6** | Financial Edge Cases (8 chat + API) | **FAIL (P0)** | Partial payments worked, but duplicate payment turn returned HTTP 500, overpayment did not create advance credit (schema missing `0003`), invoice cancel & return lacked AI tools (return adjusted stock only!), quantity edit created a new order, and `POST /api/invoices` returned HTTP 500 (`additional_charges` missing). |
| **Test 7** | Context & Memory (5 turns, 3 sessions) | **PARTIAL** | Cross-session Geniffy recall of `Memory Priya`'s 3 kg Basmati Rice order (`ORD-20261214-10e2a0`) succeeded. However, `"Give her the same order again"` lost pronoun context and asked about `Edge Finance Buyer`, and Geniffy's `briefingSnippet` leaked unrelated Shop A customer facts (`ORD-20261214-35e521`, `ORD-20261214-d8ec95`) into `Memory Priya`'s briefing. |
| **Test 8** | Adversarial Language (11 turns) | **FAIL (P0)** | 10 of 11 ambiguous/contradictory prompts were safely refused with clarification questions, **but Turn 5 (`"He paid me, not the other way around."`) guessed `Edge Finance Buyer` and recorded an unauthorized ₹440 payment**. |
| **Test 9** | Security & Data Integrity (14 checks) | **FAIL (P0)** | Unauth chat (`401`), cross-shop customer GET (`404`), cross-shop order POST (`500` blocked), negative payment/qty in chat & API (`400`/blocked), and cross-shop chat lookup (`0` results, no leak) passed. **Failed:** concurrent `POST /api/payments` with identical `idempotencyKey` inserted duplicate payments (`201` + `201`), and initial cross-shop chat returned intermittent `500`. |

---

## Prioritized Remediation Plan (Separate Phase)

> Per audit rules, **no application code was modified during this test phase**. Below is the recommended remediation sequence:

1. **P0 — Apply & Verify `0003_wholesale_erp_upgrade.sql` on Production Supabase:** Restore `invoices.additional_charges`, `customer_ledger_entries`, `inventory_movements`, `returns`, and `advance_balance` so ERP endpoints and ledger queries function.
2. **P0 — Enforce Atomic DB Idempotency on Payments & Orders:** Add a unique partial index `(shop_id, idempotency_key)` where `idempotency_key IS NOT NULL` on `payments` and `orders` (or handle unique violation `23505` by returning the existing record) to eliminate concurrent double-charging.
3. **P0 — Require Explicit Confirmation / Strict Slot Validation for Financial Mutations in AI:** Never allow `payment_record` or `order_create` to execute when customer name or payment amount was not explicitly stated in the user's prompt (or confirmed in conversation).
4. **P1 — Pass Bounded Conversation History to `runGeminiToolLoop`:** Load the last 10–15 turns from `chat_messages` for `conv.id` into `contents` so pronouns (`"his"`, `"her"`, `"that order"`, `"first Rahul"`) resolve accurately.
5. **P1 — Implement Missing AI Tools with Confirmation Gates:** Add `customer_update`, `order_update` (or quantity/item adjustment), `order_cancel` / `invoice_cancel`, and `return_create`, and forbid `product_update` from masquerading as an order/return adjustment.
6. **P1 — Enforce Ambiguity Check in `customer_search` / `payment_record` / `order_create`:** When >1 customer matches a name (e.g., `Rahul`), always return `needs_clarification` listing full names/phones instead of picking the first match.
7. **P2 — Fix `customer_ledger_get` UUID Lookup & Geniffy Customer Filtering:** Fix `Customer "<uuid>" not found` when `customer_ledger_get` receives a UUID, and filter Geniffy `briefing()` facts strictly by `customer_<id>` before injecting into the prompt.
8. **P2 — Graceful Error Handling for Intermittent Gemini/Serverless 500s:** Wrap `runGeminiToolLoop` and `/api/chat` external calls with structured retry + user-friendly fallback instead of raw HTTP `500`.

---

## Phase 1.1 — Security & Financial Integrity Corrections Update

- **Branch:** `fix/p0-remediation-phase-1`
- **Commit SHA:** `7f01294b339ee2ce4c8c6d81a51f5d2d9b8d64d3`
- **Database Environment Used:** Local in-memory store (`Vitest` test mode). No disposable external PostgreSQL/Supabase instance, `psql`, `docker`, or `supabase` CLI is installed in this environment, and production Supabase was intentionally **not** modified.
- **Tests Executed:**
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm test` (`vitest run`): **36 passed | 2 skipped** across 4 test files:
    - `tests/p0-financial-safety.test.ts`: **14 passed** (fail-closed missing `userMessage`, partial-token customer rejection, invoice/date/phone/quantity not mistaken for payment amount, ambiguous/speculative/reversed-direction payment rejection, order correction intent, return intent & multi-invoice clarification, duplicate return prevention, concurrent idempotent payments, rollback on failure, migration 0004 RPC grant verification, cross-shop rejection, tax/discount/charges order math & payable-delta ledger entry, FIFO invoice allocation)
    - `tests/dhandly.test.ts`: **12 passed**
    - `tests/erp-upgrade.test.ts`: **10 passed**
    - `tests/live-ai-geniffy.test.ts`: **2 skipped** (live API suite requires `LIVE_VERIFY=true`)
  - `npm run lint`: **PASS** (`No ESLint warnings or errors`)
  - `npm run build`: **PASS** (26/26 routes compiled cleanly)
  - **PostgreSQL RPC integration tests:** **NOT EXECUTED** against live PostgreSQL (no disposable PostgreSQL/Supabase test database available locally; production DB untouched).
- **Migration Safety Status:**
  - `0004_p0_financial_safety_rpcs.sql` checks for duplicate `(shop_id, key)` rows before creating `idx_idempotency_keys_shop_key` (raises an error instead of deleting history), revokes `PUBLIC, anon, authenticated` execute grants on `record_payment_tx` and `correct_order_item_tx` (`service_role` only), validates `shop_id` ownership and `auth.uid()` membership, and preserves tax/discounts/additional charges in `correct_order_item_tx`. **Not yet applied to production.**
- **Unresolved Defects Remaining for Subsequent Phases:**
  - Production Supabase still lacks `0003_wholesale_erp_upgrade.sql` and `0004_p0_financial_safety_rpcs.sql`.
  - P1 multi-turn conversation history in `runGeminiToolLoop` (`src/lib/ai/engine.ts`), `customer_update` tool, `order_cancel` / `invoice_cancel` AI tools, `customer_ledger` UUID lookup, and Geniffy customer-level briefing filtering remain open for Phase 2+.
- **Production Deployment Status:** **NOT DEPLOYED / NOT READY FOR PRODUCTION** — local tests pass, but live PostgreSQL RPC execution, `0003` + `0004` migration parity on a disposable Supabase database, and live re-testing remain unverified.

---

## Phase 1.2 — Resolution of Remaining P0 Blockers Update

- **Branch:** `fix/p0-remediation-phase-1`
- **Code Commit SHA:** `4deb034755c19358ae62994a93d560c72888b321` (prior Phase 1.1 commit: `7f01294b339ee2ce4c8c6d81a51f5d2d9b8d64d3`)
- **Defects Fixed in Phase 1.2:**
  1. **Schema Mismatch (`0003` vs `0004` vs `repository.ts`):** Standardized on canonical `invoices.additional_charges` and `invoices.advance_used` (removing non-existent `advance_applied` and stored `outstanding_amount` from `0004_p0_financial_safety_rpcs.sql` and `correctOrderItemQuantity`), and fixed `stock_movements` inserts in `0004` to use `(shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes)`.
  2. **Strict Order Creation Authorization (`authorization.ts` & `tools.ts`):** `validateOrderAuthorization` now requires explicit order placement intent, unambiguous customer identity, and explicit product/quantity match in `userMessage` while rejecting questions and speculative statements; `execOrderCreate` now validates all products, quantities, and authorization **before** creating any new customer record.
  3. **Multi-Amount Payment Clause Attribution (`authorization.ts`):** `hasExplicitPaymentAmount` now parses clauses and excludes owed/due/invoice/refund clauses so `"Rahul Verma paid ₹500 but still owes ₹200"` authorizes `500` and rejects `200`, `"invoice is ₹500; he paid ₹300"` authorizes `300` and rejects `500`, `"may pay ₹500 tomorrow"` is rejected, and mixed payment + refund statements are rejected.
  4. **Atomic Product Return RPC (`create_product_return_tx` in `0004` & `erp-repository.ts`):** Replaced separate non-atomic REST writes in `createProductReturn` with transactional `create_product_return_tx` (`FOR UPDATE` invoice lock, DB-enforced `idempotency_keys`, returnable-quantity check, `returns` + `return_items` + `products` + `stock_movements` + `customer_ledger_entries`, `service_role`-only grants).
- **Database Environment Used:** Local in-memory store (`Vitest` test mode). No `psql`, `docker`, `supabase` CLI, or disposable PostgreSQL/Supabase test project is available locally, and production Supabase was intentionally not modified.
- **Migration Execution Results (`0001 → 0002 → 0003 → 0004`):** **NOT EXECUTED** against live PostgreSQL due to unavailability of a disposable PostgreSQL/Supabase test environment. In-memory unit/regression tests and static SQL assertions do **not** replace real PostgreSQL execution.
- **Tests Executed & Actual Results:**
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm test` (`vitest run`): **38 passed | 2 skipped** across 4 files (`tests/p0-financial-safety.test.ts` **16/16 passed**, `tests/dhandly.test.ts` **12/12 passed**, `tests/erp-upgrade.test.ts` **10/10 passed**, `tests/live-ai-geniffy.test.ts` **2 skipped** without `LIVE_VERIFY=true`)
  - `npm run lint`: **PASS** (`No ESLint warnings or errors`)
  - `npm run build`: **PASS** (all 26 routes compiled cleanly)
  - **PostgreSQL RPC integration tests:** **NOT EXECUTED** (no disposable PostgreSQL/Supabase test environment available).
- **Remaining P0/P1 Defects & Blockers:**
  - Real PostgreSQL execution of `0001 → 0002 → 0003 → 0004` and live concurrency/RLS/RPC tests against a disposable PostgreSQL/Supabase instance remain unverified.
  - Production Supabase still lacks `0003` and `0004`.
  - P1 multi-turn conversation history in `runGeminiToolLoop`, `customer_update`, `order_cancel`/`invoice_cancel` AI tools, `customer_ledger` UUID lookup, and Geniffy customer-level briefing filtering remain open for subsequent phases.
- **Explicit Production Readiness Verdict:** **NOT READY FOR PRODUCTION** — real PostgreSQL integration tests have not passed against an actual database yet.

---

## Phase 1.3 — Financial Integrity Gaps & Real PostgreSQL Verification Update

- **Branch:** `fix/p0-remediation-phase-1`
- **Code Commit SHA:** `00f5a20a6f5f2ed31e141dfb0d8249bbe085d91d` (prior Phase 1.2 code commit: `4deb034755c19358ae62994a93d560c72888b321`)
- **PostgreSQL Version & Test Environment:**
  - `PostgreSQL 19.0 (PGlite 0.6.3) on wasm32-unknown-emscripten` (disposable in-process PostgreSQL instance in `tests/postgres-integration.test.ts`).
  - Minimal Supabase `auth.uid()`, `auth.users`, `anon`, `authenticated`, and `service_role` scaffolding created in the disposable instance; `CREATE EXTENSION IF NOT EXISTS "pgcrypto"` stripped because PostgreSQL 19 natively provides `gen_random_uuid()`.
  - Production Supabase was **not** modified.
- **Migration Execution Results (`0001 → 0002 → 0003 → 0004`):**
  - **PASS** — all 4 migrations executed cleanly in order on PostgreSQL 19.0 (`PGlite`).
  - Verified `SECURITY DEFINER` privilege lock-down in `pg_proc`: `anon` and `authenticated` have `EXECUTE = false`; `service_role` has `EXECUTE = true` for `record_payment_tx`, `correct_order_item_tx`, and `create_product_return_tx`.
- **Changes Implemented in Phase 1.3:**
  1. **Deterministic Return Idempotency (`execReturnCreate`, `engine.ts`):** Derived a stable SHA-256 `idempotencyKey` from `(shopId, conversationId, invoiceId, productId, quantity, settlementType, userMessage)` when no explicit key is supplied, ensuring retries in the same conversation/turn return the original result while separate returns in new conversations succeed independently.
  2. **Removed Unsafe Non-Atomic Fallbacks (`createProductReturn`, `recordPayment`):** Removed multi-step REST fallbacks when `create_product_return_tx` or `record_payment_tx` is missing (`PGRST202`); both now fail closed with `CONFIG_ERROR` requiring migration `0004`.
  3. **Full Item-Level Tax & Discount Recalculation (`correct_order_item_tx` & `correctOrderItemQuantity`):** Recalculates `invoice_items` (`discount_amount`, `tax_amount`, `line_total`) and `invoices` (`subtotal`, `tax_amount`, `discount_amount`, `additional_charges`, `advance_used`, `total_amount`, `status`) using `calculator.ts` rules, and writes exact payable-delta entries to `customer_ledger_entries`.
- **Exact Commands & Verification Results:**
  - `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
  - `npm test` (`vitest run`): **45 passed | 2 skipped** across 5 files:
    - `tests/postgres-integration.test.ts`: **6/6 passed** (migrations `0001→0004`, `pg_proc` RPC grants, concurrent `record_payment_tx` idempotency, concurrent `create_product_return_tx` idempotency & returnable-quantity limit, `correct_order_item_tx` with 10% item discount + 18% GST + ₹50 invoice discount + ₹20 charges + ₹100 advance + ₹400 paid + status `partial → paid` + ledger credit `531`, rollback on insufficient stock & cross-shop rejection)
    - `tests/p0-financial-safety.test.ts`: **17/17 passed**
    - `tests/dhandly.test.ts`: **12/12 passed**
    - `tests/erp-upgrade.test.ts`: **10/10 passed**
    - `tests/live-ai-geniffy.test.ts`: **2 skipped** (requires `LIVE_VERIFY=true`)
  - `npm run lint` (`next lint`): **PASS** (`No ESLint warnings or errors`)
  - `npm run build` (`next build`): **PASS** (all 26 routes compiled cleanly)
- **Remaining P0/P1 Defects & Blockers Before Production:**
  - Migrations `0003` and `0004` are not yet applied to production Supabase (must be applied manually in a maintenance window after checking for any duplicate `idempotency_keys`).
  - P1 defects remain for Phase 2+: multi-turn conversation history in `runGeminiToolLoop`, `customer_update` tool, `order_cancel`/`invoice_cancel` AI tools, `customer_ledger` UUID lookup, and Geniffy customer-level briefing filtering.
- **Explicit Production Readiness Verdict:** **NOT READY FOR PRODUCTION** — P0 financial-safety RPCs, concurrency, rollbacks, and migrations `0001→0004` are now verified on real PostgreSQL 19.0 (`PGlite`), but production Supabase still lacks `0003`/`0004` and P1 conversational defects remain open.

---

## Phase 1.4 — Final Financial Integrity & Independent-Connection PostgreSQL Verification

- **Branch:** `fix/p0-remediation-phase-1`
- **Code Commit SHA:** `86b81232cc87f8038406e82bffbec03548588599` (prior Phase 1.4 commit: `96fb426a9d3cd9c7cf700a092bc3bfd7f164a288`)
- **CI PostgreSQL Run:** `https://github.com/afrozmiddya/DHANDLY/actions/runs/49462038734` (**PASS**)
- **PostgreSQL Server Version & Test Environment:**
  - `PostgreSQL 16.16 (Debian 16.16-1.pgdg13+1) on x86_64-pc-linux-gnu, 64-bit` (disposable GitHub Actions `postgres:16` service container).
  - **Independent Connections Used:** **3** separate `pg.Client` TCP connections (`c1`, `c2`, `c3`) in `tests/postgres-concurrency.test.ts` applying `0001 → 0002 → 0003 → 0004` to a clean schema.
  - Production Supabase was **not** modified.
- **Changes Implemented in Phase 1.4:**
  1. **Persistent `messageId`-Based Idempotency (`appendChatMessage`, `engine.ts`, `route.ts`, `tools.ts`):** Each user chat message persists a stable `messageId` (reused on server retries). `execReturnCreate`, `execPaymentRecord`, and `execOrderCreate` derive deterministic SHA-256 idempotency keys from `ctx.messageId` (preserving explicit `args.idempotencyKey` from trusted internal callers and failing closed on returns if neither `messageId` nor `idempotencyKey` is supplied).
  2. **Removed Unsafe `cancelInvoice` Fallback (`erp-repository.ts`):** Removed the multi-step REST fallback when `cancel_invoice_tx` is missing; `cancelInvoice` now fails closed with `CONFIG_ERROR` requiring migration `0003`.
  3. **Fixed `advance_used` Settlement in `record_payment_tx` (`0004_p0_financial_safety_rpcs.sql`):** Caught by the multi-item PostgreSQL 16 CI test: `record_payment_tx` now accounts for `invoices.advance_used` when computing `v_due` and transitioning invoice `status` to `'paid'`.
- **Exact Concurrency, Financial & Rollback Results (PostgreSQL 16.16, 3 Independent Connections):**
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm test` (`vitest run` in CI with `TEST_DATABASE_URL`): **49 passed | 2 skipped** across 6 files:
    - `tests/postgres-concurrency.test.ts`: **4/4 passed**:
      1. 3 concurrent `record_payment_tx` calls with identical `idempotencyKey` across `c1`/`c2`/`c3` -> **1** `payments` row, **1** `customer_ledger_entries` row, `paid_amount = 250`, `status = 'partial'`, `customerOutstanding = 350`.
      2. 3 concurrent identical `create_product_return_tx` calls -> **1** return; 3 competing over-return calls -> **1** fulfilled, **2** rejected, total returned qty = `3` (never exceeds invoiced `3`), stock reconciled to `30`.
      3. Multi-item invoice (5% GST + 10% item discount on Sugar; 18% GST + 5% item discount on Almonds; ₹50 invoice discount; ₹25 charges; ₹100 `advance_used`; ₹1,000 paid) followed by quantity decrease (`10 → 6`) and increase (`4 → 5`) -> exact parity with `calculateInvoice()`, net `manual_adjustment` ledger delta matches `expectedAfter2.grandTotal - calc0.grandTotal`, and paying remaining balance transitions `status` to `'paid'`.
      4. Forced failures (`create_product_return_tx` over-return and `correct_order_item_tx` insufficient stock) -> `0` return rows, `0` dangling `idempotency_keys` rows, stock and order totals unchanged.
    - `tests/postgres-integration.test.ts`: **6/6 passed**
    - `tests/p0-financial-safety.test.ts`: **17/17 passed** (including all 5 `messageId` return idempotency scenarios)
    - `tests/dhandly.test.ts`: **12/12 passed**
    - `tests/erp-upgrade.test.ts`: **10/10 passed**
    - `tests/live-ai-geniffy.test.ts`: **2 skipped** (`LIVE_VERIFY=true` not set)
  - `npm run lint`: **PASS** (`No ESLint warnings or errors`)
  - `npm run build`: **PASS** (26/26 routes compiled cleanly)
- **Remaining Defects & Limitations:**
  - Migrations `0003` and `0004` are not yet applied to production Supabase.
  - P1 conversational defects (multi-turn conversation history in `runGeminiToolLoop`, `customer_update`, `order_cancel`/`invoice_cancel` AI tools, `customer_ledger` UUID lookup, Geniffy customer-level briefing filtering) remain open for Phase 2+.
- **Phase 1 Verdict:** **PHASE 1 COMPLETE (P0 Financial Integrity Verified on Disposable PostgreSQL 16.16 with 3 Independent Connections)** — **NOT READY FOR PRODUCTION** until migrations `0003`/`0004` are applied to production Supabase and Phase 2+ P1 fixes are completed.

---

## Phase 1.4.1 — End-to-End Idempotency Enforcement Update

- **Branch:** `fix/p0-remediation-phase-1`
- **Code Commit SHA:** `8e685dd2cdedc34adc46b91477ac93fbb97ea0b2`
- **CI PostgreSQL Run:** `https://github.com/afrozmiddya/DHANDLY/actions/runs/49466970083` (`status: completed`, `conclusion: success`)
- **Test Environment & PostgreSQL Version:** `PostgreSQL 16.16 (Debian 16.16-1.pgdg13+1) on x86_64-pc-linux-gnu, 64-bit` (GitHub Actions `postgres:16` service container with 3 independent `pg.Client` TCP connections) + local `Vitest` / `PGlite` (`PostgreSQL 19.0`).
- **Changes Implemented:**
  1. **Stable `messageId` Required End-to-End (`ChatAssistant.tsx`, `/api/chat`, `appendChatMessage`):** `ChatAssistant` generates one `crypto.randomUUID()` per new user submission and reuses that exact `messageId` on retry (via the `"Retry with same ID"` button on failed submissions) while generating a fresh UUID for new messages; `confirmRepeatOrder` uses a stable UUID per confirmation token. `POST /api/chat` rejects normal chat submissions missing `messageId` with HTTP `400`. `appendChatMessage` deduplicates retried `messageId` submissions.
  2. **Required & Operation-Scoped Idempotency (`0004_p0_financial_safety_rpcs.sql`, `repository.ts`, `erp-repository.ts`, `tools.ts`, `/api/orders`, `/api/payments`, `/api/returns`):**
     - `create_order_tx`, `record_payment_tx`, `correct_order_item_tx`, and `create_product_return_tx` all reject NULL/empty `p_idempotency_key` at the PostgreSQL level, claim `idempotency_keys` lock-first (`ON CONFLICT DO NOTHING`), reject cross-operation key reuse (`v_existing_op IS DISTINCT FROM '<operation>'`), and are restricted to `service_role`.
     - TypeScript repositories and REST endpoints (`/api/orders`, `/api/payments`, `/api/returns`) require non-empty `idempotencyKey` (body or `x-idempotency-key` header) and fail closed.
     - AI tools (`execOrderCreate`, `execPaymentRecord`, `execOrderCorrect`, `execReturnCreate`) derive operation-prefixed SHA-256 keys (`ord-`, `pay-`, `cor-`, `ret-`) from `ctx.messageId` (preserving explicit keys from trusted callers and failing closed when both `messageId` and `idempotencyKey` are absent).
- **Exact Test Counts (CI Run `49466970083`):**
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm test` (with `TEST_DATABASE_URL` against `PostgreSQL 16.16`): **52 passed | 2 skipped (54 total)** across 6 files:
    - `tests/postgres-concurrency.test.ts`: **6/6 passed** (3-connection `record_payment_tx`, `create_product_return_tx` & competing over-returns, multi-item invoice calculation parity, forced failure rollback, 3-connection `create_order_tx` retry, missing key & cross-operation key rejection across all 4 RPCs)
    - `tests/postgres-integration.test.ts`: **6/6 passed**
    - `tests/p0-financial-safety.test.ts`: **18/18 passed** (including `POST /api/chat` missing `messageId` -> `400`, `appendChatMessage` retry deduplication, fail-closed missing `messageId`)
    - `tests/dhandly.test.ts`: **12/12 passed**
    - `tests/erp-upgrade.test.ts`: **10/10 passed**
    - `tests/live-ai-geniffy.test.ts`: **2 skipped** (`LIVE_VERIFY=true` not set)
  - `npm run lint`: **PASS** (`No ESLint warnings or errors`)
  - `npm run build`: **PASS** (26/26 routes compiled cleanly)
- **Remaining Limitations & Blockers:**
  - Production Supabase still lacks migrations `0003` and `0004` (and `0004` must be applied only after verifying zero duplicate `(shop_id, key)` rows exist in production `idempotency_keys`).
  - Phase 2+ P1 conversational defects remain open (multi-turn conversation history in `runGeminiToolLoop`, `customer_update`, `order_cancel`/`invoice_cancel` AI tools, `customer_ledger` UUID lookup, Geniffy customer-level briefing filtering).
- **Verdict:** **NOT READY FOR PRODUCTION** (Phase 1.4.1 end-to-end idempotency **PASS** on CI PostgreSQL 16.16, but production database migration `0003`/`0004` and Phase 2+ P1 fixes remain open blockers).

---

## Phase 1.4.2 — Strict Message-Level Replay Protection Update

- **Branch:** `fix/p0-remediation-phase-1`
- **Code Commit SHA:** `84e316f70a64ece1f8da1b5e23bb1d76a766737a`
- **CI PostgreSQL Run:** `https://github.com/afrozmiddya/DHANDLY/actions/runs/49470592486` (`status: completed`, `conclusion: success`)
- **Test Environment & PostgreSQL Version:** `PostgreSQL 16.16 (Debian 16.16-1.pgdg13+1) on x86_64-pc-linux-gnu, 64-bit` (GitHub Actions `postgres:16` service container with 3 independent `pg.Client` TCP connections) + local `Vitest` / `PGlite` (`PostgreSQL 19.0`).
- **Changes Implemented:**
  1. **Message-Scoped Operation Keys (`src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`):** AI-triggered mutations (`order.create`, `order.repeat`, `payment.record`, `order.correct`, `return.create`) now derive idempotency keys solely from `(shopId, messageId, operationType, seq)` via `deriveMessageScopedKey`. AI-generated arguments (customer, amount, product, quantity, payment method) are excluded from key derivation so retries with altered model interpretations collide on the same key instead of creating new operations.
  2. **Canonical Payload Fingerprint Protection (`supabase/migrations/0005_strict_replay_protection.sql`, `src/lib/db/repository.ts`, `src/lib/db/erp-repository.ts`, `src/lib/db/local-store.ts`):** Added `payload_hash` and `updated_at` to `idempotency_keys` and updated `create_order_tx`, `record_payment_tx`, `correct_order_item_tx`, and `create_product_return_tx` to enforce SHA-256 `payload_hash` matching atomically in PostgreSQL:
     - Same key + same payload -> returns stored result with `idempotentReplay: true`.
     - Same key + different payload -> raises `Idempotency conflict` (mapped to HTTP `409 CONFLICT` via `DhandlyError`).
     - Cross-operation key reuse or missing key -> fails closed.
  3. **Persistent Request-Level Replay Protection (`chat_request_locks`, `claimChatRequest`, `completeChatRequest`, `failChatRequest`):** `runBusinessAssistantTurn()` requires `messageId`, claims a persistent `(shop_id, message_id)` lock in PostgreSQL (`chat_request_locks`, RLS enabled, `service_role`-only access) with `processing` / `completed` / `failed` states, returns cached responses on completed duplicates, rejects concurrent active duplicates, and prevents blind re-execution if a turn was interrupted after partial progress.
  4. **Side-Effect Deduplication (`src/lib/ai/tools.ts`):** `logActivity` and Geniffy memory writes/corrections are skipped whenever `idempotentReplay === true`, preventing duplicate audit logs or memory entries on replay.
- **Exact Test Counts (CI Run `49470592486`):**
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm test` (with `TEST_DATABASE_URL` against `PostgreSQL 16.16`): **55 passed | 2 skipped (57 total)** across 6 files:
    - `tests/postgres-concurrency.test.ts`: **8/8 passed** (includes Phase 1.4.2 payload fingerprint conflict tests across order/payment/customer + 3-connection `chat_request_locks` race & cross-shop isolation)
    - `tests/postgres-integration.test.ts`: **6/6 passed** (`0001 -> 0002 -> 0003 -> 0004 -> 0005` on PGlite)
    - `tests/p0-financial-safety.test.ts`: **19/19 passed**
    - `tests/dhandly.test.ts`: **12/12 passed**
    - `tests/erp-upgrade.test.ts`: **10/10 passed**
    - `tests/live-ai-geniffy.test.ts`: **2 skipped** (`LIVE_VERIFY=true` not set in CI)
  - `npm run lint`: **PASS** (`No ESLint warnings or errors`)
  - `npm run build`: **PASS** (26/26 routes compiled cleanly)
- **Remaining Limitations & Blockers:**
  - Production Supabase still requires applying migrations `0003`, `0004`, and `0005` in order (after verifying zero duplicate `(shop_id, key)` rows in `idempotency_keys`).
  - Phase 2+ P1 conversational defects remain open (multi-turn conversation history in `runGeminiToolLoop`, `customer_update`, `order_cancel`/`invoice_cancel` AI tools, `customer_ledger` UUID lookup, Geniffy customer-level briefing filtering).
- **Verdict:** **PASS (Phase 1.4.2 Strict Message-Level Replay Protection)** — Zero P0 financial idempotency or replay defects remain in the remediated branch; **NOT READY FOR PRODUCTION** until migrations `0003`–`0005` are applied to production Supabase and Phase 2+ P1 fixes are completed.

---

## Phase 1 Final Closure & Sign-Off Update

- **Branch:** `fix/p0-remediation-phase-1`
- **Final Code Commit SHA:** `d8fe5f99d2a8a1cb62894c6fe2c8f32e3fe6a16b`
- **CI PostgreSQL Run:** `https://github.com/afrozmiddya/DHANDLY/actions/runs/49477182629` (`status: completed`, `conclusion: success`)
- **Test Environment:** `PostgreSQL 16.16 (Debian 16.16-1.pgdg13+1)` (3 independent `pg.Client` connections) + local `Vitest` / `PGlite` (`PostgreSQL 19.0`).
- **Additional Phase 1 Closure Fixes:**
  1. **Lease & Fencing Ownership (`0006_phase1_final_closure.sql`, `repository.ts`, `engine.ts`, `tools.ts`):** Added `lease_token`, `lease_expires_at`, and `fence_version` on `chat_request_locks` with atomic `claim_chat_request_tx`, `mark_chat_request_mutated_tx`, `complete_chat_request_tx`, and `fail_chat_request_tx` RPCs so displaced workers are fenced out and interrupted turns with committed mutations fail closed.
  2. **Expense Idempotency (`0006_phase1_final_closure.sql`, `repository.ts`, `/api/expenses`, `StructuredModules.tsx`, `tools.ts`):** Added `create_expense_tx` with canonical SHA-256 `payload_hash` fingerprinting, required `idempotencyKey` on `POST /api/expenses` and `execExpenseCreate`, and `idempotentReplay` activity-log deduplication.
  3. **Atomic Customer Creation (`0006_phase1_final_closure.sql`, `repository.ts`, `tools.ts`):** Moved new-customer creation inside `create_order_tx` (`p_new_customer_name`) so failed orders leave zero orphan customers, retries never create duplicate customers, and partial name collisions trigger `needs_clarification`.
  4. **Server-Bound Repeat-Order Confirmation (`/api/chat`, `ChatAssistant.tsx`, `engine.ts`, `tools.ts`):** Replaced random `confirmKeysRef` client keys with persisted `confirmationToken` UUIDs and deterministic `repeat-confirm-<token>` idempotency keys enforced by `create_order_tx` across page reloads and concurrent clicks.
- **Exact Test Counts (CI Run `49477182629`):** **62 passed | 2 skipped (64 total)** (`postgres-concurrency.test.ts` 13/13, `p0-financial-safety.test.ts` 21/21, `dhandly.test.ts` 12/12, `postgres-integration.test.ts` 6/6, `erp-upgrade.test.ts` 10/10; `live-ai-geniffy.test.ts` 2 skipped because live API keys are not in CI secrets).
- **Phase 1 Sign-Off Decision:** **GO — PHASE 1 COMPLETE** (lease expiry enforced in SQL & local store, safe multi-turn conversation history added to `runGeminiToolLoop` with current-message-only financial authorization, and all Phase 1 P0 financial safety & concurrency requirements verified; production deployment awaits merging and applying `0003`–`0006` to production Supabase).





