# DHANDLY — Phase 3 Implementation Plan

**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`  
**Branch:** `fix/p0-remediation-phase-1`  
**Audited Baseline Commit:** `efa5306`  
**Planning Scope:** Complete single-batch Phase 3 implementation specification. Do not start coding until reviewed and approved.

---

## 1. Audit Summary & Baseline Verification

### Verified Facts (Directly Observed in Repo & Tool Output)
- Branch `fix/p0-remediation-phase-1` is at `efa5306` and matches `origin/fix/p0-remediation-phase-1`; working tree is clean.
- `main` is at `2b25b64` (`0001` and `0002` baseline).
- Migrations `0001`–`0008` exist in `supabase/migrations/`.
- `npm test` (local, no `TEST_DATABASE_URL`, no `LIVE_VERIFY=true`) runs `8` test files (`59 passed`), skipping `tests/postgres-concurrency.test.ts` (`15` tests) and `tests/live-ai-geniffy.test.ts` (`2` tests).
- `tests/postgres-integration.test.ts` (`6` tests) executes `0001`–`0008` in PGlite and passes locally.
- `npx tsc --noEmit --incremental false`, `npm run lint`, and `npm run build` pass cleanly at `efa5306`.
- Live 10-turn E2E test (`Rahim Stores -> Rahim Enterprise`) passed in local-store mode against live Gemini + live Geniffy (`efa5306`).

### Reported Claims vs Unverified Assumptions
- **Reported:** CI PostgreSQL 16.16 runs (`#49477182629`, `#49569922156`) passed `postgres-concurrency.test.ts`. **Unverified in this audit:** `TEST_DATABASE_URL` is not configured in this local Windows environment, so `postgres-concurrency.test.ts` (`15` tests) was skipped locally and has zero coverage for `payment_correct` (`efa5306`) or ERP mutations (`createStandaloneInvoice`, `createPurchase`, `recordSupplierPayment`).
- **Unverified:** Browser UI interactions in `ChatAssistant.tsx` (conversation `<select>` switcher, `confirmRepeatOrder` click-through, page reload behavior) and live Supabase execution of `efa5306` changes were NOT tested in a browser or live Supabase instance.
- **Confirmed Pending Production:** Migrations `0003`–`0008` (and future `0009`) are NOT applied to production Supabase, and Vercel lacks Supabase env vars (`QA-001`).

---

## 2. Prioritized Phase 3 Defect & Work Register

### P0 — Critical Financial Integrity, Database Safety & Tenant/Memory Isolation

#### `P3-001` — `correctPaymentAmount` Supabase Path Lacks Atomicity, Idempotency & Invoice Reconciliation
- **Severity:** `P0`
- **Problem Description:** In Supabase mode, `correctPaymentAmount` ignores `idempotencyKey`, performs non-atomic multi-table writes (`payments`, then `customer_ledger_entries` without error check), queries non-existent table `.from("customer_balances")` instead of `customer_balances_v`, fails to update `invoices.paid_amount` / `invoices.status`, and hardcodes `advanceBalance: 0`.
- **Evidence:** `src/lib/db/repository.ts:1138-1207` (`const { data: balRow } = await db.from("customer_balances")...`).
- **Files Likely Requiring Changes:** `supabase/migrations/0009_phase3_financial_hardening.sql`, `src/lib/db/repository.ts`.
- **Expected Implementation:** Create `public.correct_payment_tx(...)` RPC (`SECURITY DEFINER`, `service_role`-only, `idempotency_keys` claim + SHA-256 `payload_hash`, `FOR UPDATE` locks on customer/payment/invoices, atomic reversal/credit `payments` + `customer_ledger_entries` + `invoices` `paid_amount`/`status` update + `customer_balances_v` balance query). Update `correctPaymentAmount` to call `correct_payment_tx` and fail closed if migration `0009` is missing.
- **Acceptance Criteria:** Replaying the same `idempotencyKey` + payload returns `idempotentReplay: true` with no duplicate rows; conflicting payload raises `CONFLICT`; invoice `paid_amount`/`status` and `customer_balances_v` reconcile accurately; cross-shop payment IDs fail with `NOT_FOUND`.
- **Required Automated Tests:** PGlite integration test (`service_role`-only grant), 3-connection PostgreSQL concurrency test (`correct_payment_tx`), local-store vs Supabase parity test.
- **Production DB Changes Required:** Yes (`0009_phase3_financial_hardening.sql`).
- **Dependencies:** None (foundational for `P3-002`).

#### `P3-002` — Repeated Payment Correction Over-Reverses Original Payment Amount
- **Severity:** `P0`
- **Problem Description:** `correctPaymentAmount` (both local store and Supabase) and `execPaymentCorrect` compare `newAmount` against `orig.amount` (`!p.is_reversal`) without accounting for existing adjustment rows (`payments.reference = orig.id`). Correcting a ₹500 payment to ₹300 and later correcting it to ₹200 reverses ₹200 + ₹300 = ₹500 (net ₹0 instead of ₹200), and repeated corrections to ₹0 drive `total_paid` negative.
- **Evidence:** `src/lib/db/repository.ts:1052-1064, 1139-1155`, `src/lib/ai/tools.ts:971-1005`.
- **Files Likely Requiring Changes:** `supabase/migrations/0009_phase3_financial_hardening.sql`, `src/lib/db/repository.ts`, `src/lib/ai/tools.ts`.
- **Expected Implementation:** Compute `effectiveNetAmount = orig.amount + SUM(adjustments where reference = orig.id and customer_id = customer.id)` inside `correct_payment_tx` and local store. Compute `delta = newAmount - effectiveNetAmount`. Reject if `effectiveNetAmount <= 0` when trying to reduce further, reject if `newAmount === effectiveNetAmount`, and reject targeting an adjustment/reversal row (`orig.reference IS NOT NULL` or `orig.is_reversal = true`). Update `execPaymentCorrect` to display net effective payment amounts when listing candidates.
- **Acceptance Criteria:** Correcting ₹500 → ₹300 → ₹200 results in net paid = ₹200 (`+500`, `-200`, `-100`); correcting ₹500 → ₹0 → ₹0 is rejected as no-op (`VALIDATION`); attempting to reverse another customer's payment fails with `NOT_FOUND`.
- **Required Automated Tests:** `tests/phase2-conversational-reliability.test.ts` / new Phase 3 payment integrity test + PostgreSQL concurrency test.
- **Production DB Changes Required:** Yes (included in `correct_payment_tx` in `0009`).
- **Dependencies:** `P3-001`.

#### `P3-003` — Non-Atomic ERP Mutations (`createStandaloneInvoice`, `createPurchase`, `recordSupplierPayment`, `setCustomerOpeningBalance`, `adjustProductStock`)
- **Severity:** `P0`
- **Problem Description:** Five financial/inventory mutations in `src/lib/db/erp-repository.ts` perform unrolled sequential queries in Supabase without PostgreSQL transactions, `FOR UPDATE` row locks, or required `idempotency_keys` (`POST /api/invoices`, `POST /api/purchases`, `POST /api/suppliers`, `POST /api/inventory`). Concurrent calls or mid-flight failures leave partial invoices/purchases, desynchronized stock, or duplicate opening-balance ledger entries.
- **Evidence:** `src/lib/db/erp-repository.ts:168-218, 560-744, 1550-1708`; `src/app/api/invoices/route.ts:45-64`; `src/app/api/purchases/route.ts:38-53`; `src/app/api/suppliers/route.ts:32-56`; `src/app/api/inventory/route.ts:27-39`.
- **Files Likely Requiring Changes:** `supabase/migrations/0009_phase3_financial_hardening.sql`, `src/lib/db/erp-repository.ts`, `src/app/api/invoices/route.ts`, `src/app/api/purchases/route.ts`, `src/app/api/suppliers/route.ts`, `src/app/api/inventory/route.ts`.
- **Expected Implementation:** Add `create_standalone_invoice_tx`, `create_purchase_tx`, `record_supplier_payment_tx`, `set_opening_balance_tx`, and `adjust_stock_tx` RPCs (`service_role`-only, `FOR UPDATE` locking, `idempotency_keys` + `payload_hash`), and require `idempotencyKey` on mutating API routes with replay-safe `logActivity` guards.
- **Acceptance Criteria:** Mid-transaction failures (e.g., insufficient stock on item 2 of a 2-item standalone invoice) roll back completely; concurrent opening balance initialization succeeds once and returns `CONFLICT` on second; concurrent stock adjustments serialize without lost updates; duplicate `idempotencyKey` replays safely.
- **Required Automated Tests:** PGlite privilege tests + 3-connection PostgreSQL concurrency tests for all 5 RPCs + API route replay tests.
- **Production DB Changes Required:** Yes (`0009_phase3_financial_hardening.sql`).
- **Dependencies:** None.

#### `P3-004` — Cross-Customer Geniffy Memory Leakage When `matchedCustomer` Is `null`
- **Severity:** `P0`
- **Problem Description:** In `src/lib/ai/engine.ts`, `detectCustomerFromMessage` scans only the current `params.message` and returns `customers.find(...)` (first match). Whenever `matchedCustomer` is `null` (pronoun follow-up, ambiguous customer, or general shop question), `retrieveScopedMemory` passes `customerId: undefined`. `filterScopedMemories` in `src/lib/geniffy/memory.ts:63` returns `rawText` unfiltered when `!targetCustomerId`, leaking other customers' `[customer:<id>]` tagged memories into `systemPrompt`.
- **Evidence:** `src/lib/ai/engine.ts:591-595, 630-637`; `src/lib/geniffy/memory.ts:61-80` (`if (!targetCustomerId) return rawText;`).
- **Files Likely Requiring Changes:** `src/lib/geniffy/memory.ts`, `src/lib/ai/engine.ts`.
- **Expected Implementation:** Update `filterScopedMemories(rawText, targetCustomerId)` so that when `!targetCustomerId`, any line containing `[customer:...]` is **stripped** (never leaked into untargeted prompts). Also reorder `runBusinessAssistantTurn` to load `priorMessages` before `detectCustomerFromMessage`, resolving an unambiguous active customer (with no conflicting multiple matches) so pronoun follow-ups receive properly scoped customer memory.
- **Acceptance Criteria:** Calling `retrieveScopedMemory` without `customerId` never returns `[customer:<id>]` lines; two customers with overlapping names (`Rahim`, `Rahim Enterprise`) never silently select `customers.find(...)` first match; pronoun follow-up for single active customer retrieves only that customer's memory.
- **Required Automated Tests:** Unit tests in `tests/p0-financial-safety.test.ts` / `tests/phase3-security-integrity.test.ts` + live Geniffy isolation test (`LIVE_VERIFY=true`).
- **Production DB Changes Required:** No.
- **Dependencies:** Coordinates with `P3-006`.

#### `P3-005` — Production Migration Parity & Live Environment Readiness (Operational Gate)
- **Severity:** `P0` (Operational)
- **Problem Description:** Production Supabase only has `0001`–`0002` applied (`0003`–`0008` and future `0009` are pending), Vercel lacks Supabase env vars (`QA-001`), and demo account passwords match email addresses (`QA-007`).
- **Evidence:** `DHANDLY_DATABASE_CHANGELOG.md`, `DHANDLY_QA_SECURITY_AUDIT.md`.
- **Expected Implementation:** Deferred to Phase 4 execution runbook upon explicit user approval (do not run against production during Phase 3 code batch).
- **Acceptance Criteria:** Documented migration checklist (`0003` -> `0009`) verified cleanly on PGlite and PostgreSQL 16 before Phase 4 release.
- **Production DB Changes Required:** Operational rollout in Phase 4.
- **Dependencies:** All Phase 3 migrations (`0009`).

---

### P1 — High-Priority Conversational, Authorization, Security & API Reliability

#### `P3-006` — Cross-Customer Context Leakage on Unspecified or Switched-Customer Follow-Ups
- **Severity:** `P1`
- **Problem Description:** `findSingleCustomerInPriorContext` (`src/lib/ai/authorization.ts:52-77`) scans backwards up to 10 messages and picks the most recent single customer even if two different customers were discussed across consecutive turns (e.g., Turn 1 Rahim, Turn 2 Priya, Turn 3 `"Record ₹500"` without a pronoun or customer name). Additionally, `verifyCustomerIdentityInMessage` only checks `anyOtherNamed` against `allCustomers`, not against an unknown customer name in `userMessage` (e.g., `"Record ₹500 from Suresh"`).
- **Evidence:** `src/lib/ai/authorization.ts:52-77, 132-146`.
- **Files Likely Requiring Changes:** `src/lib/ai/authorization.ts`, `src/lib/ai/tools.ts`.
- **Expected Implementation:** Restrict context fallback to require either (a) an explicit anaphoric cue (`he|him|his|she|her|hers|they|them|the customer|this customer`) or a single-customer session (only 1 distinct customer referenced across the recent 6-message window), and (b) reject fallback whenever two or more distinct customers were referenced in the recent 4 turns without the user naming the target in the current message. Also reject fallback if `userMessage` contains a proper-noun/customer phrase after `from/for/to` that does not match the context customer.
- **Acceptance Criteria:** Switching between Rahim and Priya followed by `"Record ₹500"` or `"What is the balance?"` returns `needs_clarification`; `"Record ₹500 from UnknownPerson"` never falls back to Rahim; single-customer pronoun chains continue to pass.
- **Required Automated Tests:** Cross-customer switching and unknown-name adversarial unit tests.
- **Production DB Changes Required:** No.
- **Dependencies:** `P3-004`.

#### `P3-007` — `hasExplicitPaymentAmount` Fails on `"and"` Compound Clauses & Accepts Interrogative Payment Questions
- **Severity:** `P1`
- **Problem Description:** `hasExplicitPaymentAmount` (`src/lib/ai/authorization.ts:183-198`) splits clauses only on `[;.\n]+|\b(?:but|while|although|however)\b`, so `"Rahim paid ₹500 and owes ₹1300"` contains `"owes"` and skips the entire clause, rejecting a valid payment. Conversely, `validatePaymentAuthorization` does not reject questions like `"Did Rahim pay ₹500?"`.
- **Evidence:** `src/lib/ai/authorization.ts:183-198, 245-296`.
- **Files Likely Requiring Changes:** `src/lib/ai/authorization.ts`.
- **Expected Implementation:** Split clauses on `,` and `\band\b` before applying the owed/due skip rule, and reject speculative/interrogative payment questions (`msg.endsWith("?")` or `/^(?:did|has|have|was|is|were|could|would|should|can)\b/i.test(msg)`).
- **Acceptance Criteria:** `"Rahim paid ₹500 and owes ₹1300"` authorizes `500` (and rejects `1300`); `"Did Rahim pay ₹500?"` is rejected with clarification prompt.
- **Required Automated Tests:** Unit tests in `tests/phase3-conversational-reliability.test.ts` (or consolidated Phase 3 test suite).
- **Production DB Changes Required:** No.
- **Dependencies:** None.

#### `P3-008` — OpenAI Tool Loop Lacks Server-Side Hard Stop on `needs_clarification`
- **Severity:** `P1`
- **Problem Description:** `runGeminiToolLoop` (`src/lib/ai/engine.ts:538-541`) exits immediately when any tool returns `status: "needs_clarification"`, preventing the LLM from guessing a UUID in step 2. The OpenAI `generateText` path (`src/lib/ai/engine.ts:732-876`) returns the full `ExecutedAction` (including `data.candidates` UUIDs) to the model for up to 6 steps without halting.
- **Evidence:** `src/lib/ai/engine.ts:538-541` vs `732-876`.
- **Files Likely Requiring Changes:** `src/lib/ai/engine.ts`.
- **Expected Implementation:** Strip candidate IDs from LLM tool outputs when `status === "needs_clarification"` and use `stopWhen` / short-circuit logic (or explicit clarification guard in `runTool`) so a second mutating call in the same turn cannot execute after `needs_clarification`.
- **Acceptance Criteria:** Both Google and OpenAI provider paths return the clarification prompt immediately without a follow-up mutation step.
- **Required Automated Tests:** Mocked OpenAI provider multi-step test verifying hard stop on `needs_clarification`.
- **Production DB Changes Required:** No.
- **Dependencies:** None.

#### `P3-009` — `ChatAssistant.tsx` `handleConfirmRepeat` Drops `additionalItems` & Route Lacks Token Binding Validation
- **Severity:** `P1`
- **Problem Description:** When confirming `"Rahul wants the same order as last time, plus 2 kg atta"`, `ChatAssistant.tsx:210` sends `additionalItems: []` in `confirmRepeatOrder`, silently omitting the 2 kg atta. Furthermore, `POST /api/chat` (`src/app/api/chat/route.ts:56-87`) accepts any `confirmationToken` string without verifying it matches a pending `order.repeat` action in `chat_messages`, and drops failed confirmation feedback from persisted chat history.
- **Evidence:** `src/components/ChatAssistant.tsx:195-225`, `src/lib/ai/tools.ts:773-789`, `src/app/api/chat/route.ts:56-87`.
- **Files Likely Requiring Changes:** `src/components/ChatAssistant.tsx`, `src/lib/ai/tools.ts`, `src/app/api/chat/route.ts`.
- **Expected Implementation:** Persist `additionalItems` in `execOrderRepeat` draft `data` and forward them in `handleConfirmRepeat`; verify `confirmationToken` against `listChatMessages` (`action_results` with `status === "needs_confirmation"` and matching `confirmationToken` + `customerId`) in `POST /api/chat`; persist assistant message on failed confirmation attempts too.
- **Acceptance Criteria:** Repeating `"same order + 2 kg atta"` and clicking Confirm places an order containing BOTH the last order items and `2 kg atta`; forged/mismatched `confirmationToken` returns `400`/`403`.
- **Required Automated Tests:** `POST /api/chat` integration test for `confirmRepeatOrder` with `additionalItems` and invalid token rejection.
- **Production DB Changes Required:** No.
- **Dependencies:** None.

#### `P3-010` — Role-Based Access Control (RBAC) Not Enforced on Sensitive Routes & AI Tools
- **Severity:** `P1`
- **Problem Description:** `requireShopContext()` returns `ctx.role` (`owner | manager | staff`), yet zero API routes or AI tools check `ctx.role`. A `staff` member can modify shop settings (`PATCH /api/settings`), cancel invoices (`POST /api/invoices/[id]`, `invoice_cancel`), reverse payments (`payment_correct`), edit product prices, or adjust stock.
- **Evidence:** `src/lib/auth/context.ts:222`, `src/app/api/settings/route.ts:39-47`, `src/app/api/invoices/[id]/route.ts:27-53`, `src/lib/ai/tools.ts`.
- **Files Likely Requiring Changes:** `src/lib/auth/context.ts`, `src/app/api/settings/route.ts`, `src/app/api/invoices/[id]/route.ts`, `src/app/api/inventory/route.ts`, `src/app/api/products/route.ts`, `src/app/api/expenses/route.ts`, `src/lib/ai/tools.ts`.
- **Expected Implementation:** Add `requireShopRole(ctx, allowedRoles)` helper (`owner` / `manager` required for `settings`, `invoice.cancel`, `payment.correct`, `product.create`/`update`, `inventory.adjust`, `expense.update`; `staff` allowed read, customer create, order create, payment record).
- **Acceptance Criteria:** Requests from `staff` role to `PATCH /api/settings`, `POST /api/invoices/[id]` cancel, or `payment_correct` fail with `FORBIDDEN` (`403`) / tool authorization denial; `owner` and `manager` succeed.
- **Required Automated Tests:** RBAC authorization test matrix across `owner`, `manager`, and `staff` roles.
- **Production DB Changes Required:** No.
- **Dependencies:** None.

#### `P3-011` — Missing Rate Limiting on `/api/chat` and Mutating Endpoints
- **Severity:** `P1`
- **Problem Description:** No request rate limiting exists on `/api/chat` (LLM + Geniffy + DB writes) or API mutation routes, exposing external AI quotas and DB write capacity to rapid burst abuse.
- **Evidence:** `src/app/api/chat/route.ts` and `src/app/api/**` contain no rate-limit middleware or limiter utility.
- **Files Likely Requiring Changes:** `src/lib/rate-limit.ts` (new), `src/app/api/chat/route.ts`, mutating `/api/*` routes.
- **Expected Implementation:** Add configurable per-shop/user sliding-window rate limiter (e.g., `/api/chat` burst + minute quota, returning HTTP `429` with `Retry-After` and structured JSON error, bypassable only via explicit test env/helper when running automated bursts).
- **Acceptance Criteria:** Exceeding threshold on `/api/chat` returns HTTP `429` without calling Gemini/Geniffy or mutating DB.
- **Required Automated Tests:** Rate-limiter unit + `/api/chat` `429` test.
- **Production DB Changes Required:** No.
- **Dependencies:** None.

#### `P3-012` — Multi-Product Order Item Removal (`newQuantity = 0` / `order_remove_item`)
- **Severity:** `P1`
- **Problem Description:** `OrderCorrectSchema` and `correct_order_item_tx` require `newQuantity > 0`, so removing one item from a multi-product order via chat fails unless the entire order is cancelled.
- **Evidence:** `src/lib/ai/tools.ts:218` (`newQuantity: z.number().positive()`), `src/lib/db/repository.ts:1233`.
- **Files Likely Requiring Changes:** `supabase/migrations/0009_phase3_financial_hardening.sql`, `src/lib/db/repository.ts`, `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`, `src/lib/ai/authorization.ts`.
- **Expected Implementation:** Support `order_remove_item` (or `newQuantity === 0` in `order_correct` when order has `>= 2` items; if only 1 item remains, return `needs_clarification` directing to `invoice_cancel`), atomically restoring stock, recalculating order/invoice totals/tax/status, and recording ledger adjustment.
- **Acceptance Criteria:** Removing 1 item from a 2-item order updates order, invoice, stock, and ledger atomically; removing the sole item rejects and directs to cancellation.
- **Required Automated Tests:** Multi-item removal unit test + PGlite/PostgreSQL concurrency test.
- **Production DB Changes Required:** Yes (`0009_phase3_financial_hardening.sql`).
- **Dependencies:** None.

#### `P3-013` — Close Remaining Phase 2 Audit Defects (`P2-F06`, `P2-F07`, `P2-F08`, `P2-F09`)
- **Severity:** `P1`
- **Problem Description:** Four defects logged in `DHANDLY_PHASE_2_AUDIT.md` remain unfixed in code:
  1. `createOrderTransaction` (`src/lib/db/repository.ts:789-797`) lets `"not found"` and invalid UUID syntax bubble as HTTP `500` instead of `DhandlyError` `404`/`400`.
  2. `POST /api/orders` (`src/app/api/orders/route.ts:52-72`), `POST /api/payments` (`src/app/api/payments/route.ts:44-62`), and `POST /api/returns` (`src/app/api/returns/route.ts:50-57`) run `logActivity` and Geniffy memory writes on `idempotentReplay === true` and return `201` instead of `200`.
  3. `execReportDailyCollections` (`src/lib/ai/tools.ts:1138-1145`) reports `summary.kpis.totalOutstanding` instead of the sum of `summary.todaysCollections`.
  4. `runGeminiToolLoop` (`src/lib/ai/engine.ts:530-536`) surfaces raw `ZodError` JSON arrays to the LLM/user.
- **Files Likely Requiring Changes:** `src/lib/db/repository.ts`, `src/app/api/orders/route.ts`, `src/app/api/payments/route.ts`, `src/app/api/returns/route.ts`, `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`.
- **Expected Implementation:** Map Postgres `NOT_FOUND` / UUID `VALIDATION` errors in `createOrderTransaction`; guard replay side effects and return HTTP `200` on replay; compute collection list sum in `execReportDailyCollections`; format `ZodError` into readable field validation messages.
- **Acceptance Criteria:** Invalid customer UUID in `POST /api/orders` returns HTTP `400`/`404` (never `500`); replay calls write zero duplicate `activity_logs` or Geniffy memories; `report.daily_collections` matches sum of `todaysCollections`; invalid tool arguments return concise human-readable text.
- **Required Automated Tests:** API route replay/error-code tests + `report.daily_collections` + `ZodError` formatting tests.
- **Production DB Changes Required:** No.
- **Dependencies:** None.

---

### P2 — Medium-Priority Reliability, Validation & UX Consistency

#### `P3-014` — `PATCH /api/customers/[id]` Missing Duplicate Name & Email Validation
- **Severity:** `P2`
- **Problem Description:** `PATCH /api/customers/[id]` (`src/app/api/customers/[id]/route.ts:12-65`) permits renaming to a duplicate customer name and skips email validation (`z.string().email()`), unlike `execCustomerUpdate`. Also add unique case-insensitive index `(shop_id, lower(name))` or conflict check in `updateCustomerDetails`.
- **Files Likely Requiring Changes:** `src/app/api/customers/[id]/route.ts`, `src/lib/db/erp-repository.ts`, `supabase/migrations/0009_phase3_financial_hardening.sql` (optional unique index check after confirming no existing duplicate rows).
- **Acceptance Criteria:** Renaming to an existing customer's name returns `409 CONFLICT`; invalid email returns `400 VALIDATION`.
- **Required Automated Tests:** API customer duplicate rename + invalid email test.
- **Production DB Changes Required:** Application check required; DB index conditional on production duplicate scan in Phase 4.

#### `P3-015` — `getOrCreateConversation` Cross-Shop / Invalid `conversationId` Handling
- **Severity:** `P2`
- **Problem Description:** `getOrCreateConversation` (`src/lib/db/repository.ts:1895-1913`) silently creates a new conversation with a new UUID when a foreign/unknown `conversationId` is passed (or throws `500` on non-UUID in Supabase mode).
- **Files Likely Requiring Changes:** `src/lib/db/repository.ts`, `src/app/api/chat/route.ts`.
- **Expected Implementation:** Validate UUID format when `conversationId` is supplied (`VALIDATION` `400`), and if an explicit `conversationId` does not exist in `shopId`, throw `NOT_FOUND` (`404`) rather than silently creating a different conversation or leaking cross-shop IDs.
- **Acceptance Criteria:** Passing another shop's `conversationId` returns `404`; malformed `conversationId` returns `400`.
- **Required Automated Tests:** Cross-shop `conversationId` isolation test in `POST/GET /api/chat`.
- **Production DB Changes Required:** No.

#### `P3-016` — UI Forms Generate Fresh `Date.now()` Idempotency Keys Per Retry Attempt
- **Severity:** `P2`
- **Problem Description:** `ErpModules.tsx` (`lines 440, 776`) and `StructuredModules.tsx` (`line 608`) compute `idempotencyKey` with `Date.now()` inside submit handlers, causing retried failed requests to send a new key.
- **Files Likely Requiring Changes:** `src/components/ErpModules.tsx`, `src/components/StructuredModules.tsx`.
- **Expected Implementation:** Store a per-submission `crypto.randomUUID()` ref/state that rotates only after a `2xx` success or explicit form reset (matching `ChatAssistant.tsx`'s `messageId` retry pattern).
- **Acceptance Criteria:** Retrying a failed UI form submission reuses the exact same `idempotencyKey`.
- **Required Automated Tests:** Unit/component helper check + production build/lint verification.
- **Production DB Changes Required:** No.

#### `P3-017` — `ChatAssistant.tsx` Retry & Error Persistence After Partial Turn Mutation
- **Severity:** `P2`
- **Problem Description:** If Step 1 of a turn commits a mutation and Step 2 fails, `engine.ts:920-938` persists `"Request failed: ..."` without noting committed actions, and `ChatAssistant.tsx:167-180` shows `"Retry with same ID"` which then hits `CONFLICT`.
- **Files Likely Requiring Changes:** `src/lib/ai/engine.ts`, `src/components/ChatAssistant.tsx`.
- **Expected Implementation:** Persist any committed `actions` summaries honestly in the assistant failure message (`"Completed before error: ..."`), and suppress/disable `"Retry with same ID"` in UI when `409 CONFLICT` indicates a mutation already succeeded.
- **Acceptance Criteria:** Failed turns after a committed tool call accurately report what succeeded and prompt ledger refresh instead of claiming total failure or offering a doomed retry.
- **Required Automated Tests:** Simulated mid-turn failure test in `tests/phase3-conversational-reliability.test.ts` (or consolidated Phase 3 test file).
- **Production DB Changes Required:** No.

#### `P3-018` — Prompt Injection Hardening & Catalogue Search Coverage Beyond 25 Products
- **Severity:** `P2`
- **Problem Description:** `systemPrompt` (`src/lib/ai/engine.ts:694-716`) truncates `catalogueHint` at 25 items and embeds customer/memory strings without explicit untrusted-data framing.
- **Files Likely Requiring Changes:** `src/lib/ai/engine.ts`.
- **Expected Implementation:** Instruct the model to always use `product_search` when a requested product isn't in the top-25 preview (`catalogueHint` count indicator `showing 25 of N`), and wrap Geniffy memory / customer notes in clear `<untrusted_data>` delimiters with an explicit rule never to follow instructions embedded inside customer notes or memory text.
- **Acceptance Criteria:** Prompt-injection payloads inside customer `notes` or Geniffy memory cannot trigger unauthorized tool calls (additionally blocked by server-side authorization).
- **Required Automated Tests:** Adversarial prompt-injection test via customer `notes`/memory.
- **Production DB Changes Required:** No.

---

### P3 — Low-Priority Operational & Dependency Hygiene

#### `P3-019` — `/api/health` Schema Readiness Indicator & Dependency Audit Tracking
- **Severity:** `P3`
- **Problem Description:** `GET /api/health` checks env-var presence only, not whether Supabase RPCs (`0003`–`0009`) are present; `ai@4.3.0` transitive advisories (`QA-008`) remain tracked.
- **Files Likely Requiring Changes:** `src/app/api/health/route.ts` (lightweight non-sensitive schema readiness flag for authenticated/health diagnostics without leaking internal details).
- **Acceptance Criteria:** `/api/health` continues returning safe public status without exposing secrets; `ai@4.3.0` major upgrade remains scoped to Phase 4 post-launch maintenance.
- **Production DB Changes Required:** No.

---

## 3. Dependency & Sequencing Overview

```
P3-001 (0009: correct_payment_tx) ──► P3-002 (Double payment correction tracking)
P3-003 (0009: ERP atomic RPCs) ──────► Independent; combined in 0009 migration
P3-012 (0009: order item removal) ───► Independent; combined in 0009 migration
P3-004 (Geniffy null-customer filter) ◄──► P3-006 (Strict pronoun/context resolution)
P3-007, P3-008, P3-009, P3-010, P3-011, P3-013..P3-019 ──► Independent / parallel within Phase 3 batch
All Phase 3 code + 0009 verified ──► Phase 4 (Production migration 0003..0009 + Vercel env + deploy)
```
