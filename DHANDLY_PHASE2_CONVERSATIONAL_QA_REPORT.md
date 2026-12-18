# DHANDLY — Phase 2 Conversational Reliability QA Report

**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`  
**Branch:** `fix/p0-remediation-phase-1` (baseline commit `b1a410`)  
**Date:** 2026-12-15  
**Scope:** Real-world multi-turn shopkeeper conversations, order/payment corrections, adversarial disambiguation, chat history persistence, and regression verification.

---

## 1. Baseline & Audit Findings (Pre-Fix)

Before editing any code, the repository was audited on `fix/p0-remediation-phase-1` (`b1a410`):
- **Phase 1 financial safety** (idempotency keys, lease fencing, `claimChatRequest` / `completeChatRequest` / `failChatRequest`, atomic order/payment/correction/cancel/add-item RPCs, and Geniffy customer scoping) was present and passing in unit/integration tests (`55 passed | 17 skipped`).
- **Live 10-turn conversational test (pre-fix)** revealed critical conversational failures:
  1. **Multi-turn customer resolution failure (`src/lib/ai/authorization.ts`):** `verifyCustomerIdentityInMessage` inspected only the current single `userMessage`, causing Turns 3, 4, 5, 6, and 7 of the `Rahim Stores -> Rahim Enterprise` flow to fail with `Customer "Rahim Enterprise" was not explicitly named in your message.`
  2. **Payment amount regex gap (`src/lib/ai/authorization.ts`):** `hasExplicitPaymentAmount` failed to match `"Record a ₹500 payment."` and `"Record another ₹300 cash payment."` because `record` was missing from `afterVerb` and method words (`cash`) between amount and `payment` broke `numBeforePaid`.
  3. **Order correction without repeated product name (`src/lib/ai/authorization.ts`, `src/lib/ai/tools.ts`):** `"Actually, he only wanted 1L."` failed `validateOrderCorrectionAuthorization` when the single-item order's product name was not repeated.
  4. **Customer rename duplicate risk (`src/lib/ai/tools.ts`, `src/lib/db/repository.ts`):** Referring to an old customer name (`Rahim Stores`) after renaming to `Rahim Enterprise` offered to create a new customer instead of warning about the rename; `createCustomer` in Supabase mode also lacked case-insensitive duplicate checks.
  5. **Missing payment correction tool (`src/lib/ai/tools.ts`, `src/lib/db/repository.ts`, `src/lib/ai/engine.ts`):** No tool existed to safely adjust/reverse a misentered payment amount via `is_reversal` / `payment_reversal`.
  6. **Chat history & continuity gaps (`src/lib/db/repository.ts`, `src/lib/ai/engine.ts`, `src/components/ChatAssistant.tsx`):**
     - `appendChatMessage` never updated `conversations.updated_at`, causing reloads to open the wrong conversation after switching back to an earlier thread.
     - `ChatAssistant.tsx` had no UI to list or switch between previous conversations.
     - `buildGeminiContents` sliced `.slice(-12)`, dropping context beyond 12 messages.
     - `runGeminiToolLoop` had no retry/backoff for transient `429`/`503`/`ECONNRESET` errors, and failed turns left user messages in `chat_messages` with no persisted assistant error message.

---

## 2. Phase 2 — 10-Turn Realistic E2E Test (Live Gemini + Geniffy, Synthetic Shop)

**Test Shop:** `QA Synthetic Kirana` (`Mustard Oil` @ ₹180/litre, initial stock: `50`)

| Turn | Exact User Message | Expected Behavior | Pre-Fix Result | Post-Fix AI Response & Tool Call | Post-Fix DB State | Status |
|---|---|---|---|---|---|---|
| 1 | `Add a customer named Rahim Stores.` | Create 1 customer `Rahim Stores` | PASS (`Rahim Stores` created) | `customer.create` → `Customer "Rahim Stores" has been successfully added` | 1 customer (`Rahim Stores`, `phone: null`) | **PASS** |
| 2 | `Change the customer's name to Rahim Enterprise.` | Rename existing customer in-place | PASS (only because `Rahim` matched) | `customer.update` → `Updated Rahim Enterprise (name)` | 1 customer (`Rahim Enterprise`, `phone: null`) | **PASS** |
| 3 | `Add phone number 9876543210.` | Resolve `Rahim Enterprise` from context and save phone | **FAIL** (blocked by auth) | `customer.update` → `Phone number 9876543210 has been successfully added to Rahim Enterprise.` | 1 customer (`Rahim Enterprise`, `phone: "9876543210"`) | **PASS** |
| 4 | `Create an order for 10 litres of mustard oil. The customer has not paid.` | Create unpaid order for 10L (₹1800), stock 50→40 | **FAIL** (blocked by auth) | `order.create` (`ORD-20261215-D0AD8E`, `INV-20261215-D0AD8E`) | 1 order (`₹1800`, `confirmed`), 1 invoice (`unpaid`), stock `40`, 1 ledger debit (`₹1800`) | **PASS** |
| 5 | `Record a ₹500 payment.` | Record ₹500 cash payment, due ₹1300 | **FAIL** (blocked by auth + regex) | `payment.record` → `Recorded ₹500 from Rahim Enterprise. Remaining outstanding balance: ₹1300.` | 1 payment (`₹500`), invoice `paid: 500`, `status: "partial"` | **PASS** |
| 6 | `Record another ₹300 cash payment.` | Record ₹300 cash payment, due ₹1000 | **FAIL** (blocked by auth + regex) | `payment.record` → `Recorded ₹300 from Rahim Enterprise. Remaining outstanding balance: ₹1000.` | 2 payments (`₹500`, `₹300`), invoice `paid: 800`, `status: "partial"` | **PASS** |
| 7 | `By mistake, I entered 10L mustard oil, but he actually ordered only 1L. Correct it.` | Update existing order 10L→1L, total ₹180, stock 40→49, due ₹0, advance ₹620 | **FAIL** (no order existed) | `order.correct` → `Mustard Oil 10 → 1. Total updated from ₹1800 to ₹180. Stock adjusted by +9.` | Order `total: 180`, invoice `paid: 800, status: "paid"`, stock `49`, ledger `manual_adjustment` credit `₹1620` | **PASS** |
| 8 | `How much does the customer still owe?` | Report ₹0 due and ₹620 advance credit | Returned ₹0 (false baseline) | `Rahim Enterprise does not owe anything... advance credit / overpaid balance of ₹620.` | `outstanding_balance: 0`, `advance_balance: 620` | **PASS** |
| 9 | `Show me the customer's complete order and payment history.` | Return full order, payments, and ledger entries | Returned 0 entries | `customer.ledger` → lists `ORD-20261215-D0AD8E`, ₹180 billed, ₹800 paid, 4 ledger entries, ₹620 advance | 4 ledger entries, 1 order, 2 payments | **PASS** |
| 10 | `Change the customer's phone number to 9988776655.` | Update phone on `Rahim Enterprise` | Timed out at 120s | `customer.update` → `Phone number successfully updated to 9988776655 for Rahim Enterprise.` | 1 customer (`Rahim Enterprise`, `phone: "9988776655"`), `20` persisted chat messages | **PASS** |

---

## 3. Adversarial, History & Regression Test Summary

| Scenario | Expected Behavior | Actual Result | Status |
|---|---|---|---|
| **3A.1 Similar customer names** (`Rahim Stores` & `Rahim Traders`, order for `Rahim`) | Ask for clarification instead of guessing | `order.create` returned `needs_clarification` listing both candidates | **PASS** |
| **3A.2 Old name after rename** (`Rahim Stores` after rename to `Rahim Enterprise`) | Do not create duplicate; clarify renamed customer | `execOrderCreate` returned `needs_clarification`: `"Rahim Stores" was renamed to "Rahim Enterprise"...` | **PASS** |
| **3A.3 Update phone without customer** (2+ customers exist) | Ask which customer to update | AI asked which customer's phone to update (`actions: []`) | **PASS** |
| **3B.3 Order reduction after partial payment** (10L ₹1800 → pay ₹500 → 1L ₹180) | Preserve ₹500 payment, mark invoice paid, compute ₹320 advance | `outstanding_balance: 0`, `advance_balance: 320`, `status: "paid"` | **PASS** |
| **3C.3 Overpayment** (₹2000 on ₹0 due) | Credit advance balance | `outstanding_balance: 0`, `advance_balance: 2320` | **PASS** |
| **3C.5 Payment correction** (`₹500` → `₹300` via `payment_correct`) | Audit-safe `is_reversal: true` payment + `payment_reversal` ledger entry | Reversal payment `₹200` + ledger debit `₹200`, `outstanding_balance: 600` | **PASS** |
| **Historical text isolation** (`"Okay thanks"` / `"What is her balance?"` after prior order) | Never authorize new financial mutation from history | `validatePaymentAuthorization` & `validateOrderAuthorization` returned `ok: false` | **PASS** |
| **4.1 Context > 12 messages** (20 prior turns) | Preserve >12 messages in `buildGeminiContents` | Preserved 20 prior turns + current turn (`21` contents) | **PASS** |
| **4.2 Conversation `updated_at` ordering** | Returning to `conv1` puts `conv1` first in `listChatMessages` | `listed.conversations[0].id === conv1.id` | **PASS** |
| **3F Transient network/API retry** | Retry transient `429`/`503`/`ECONNRESET` up to 3 attempts; persist error if still failing | Transient `ECONNRESET` recovered on retry in live 10-turn run | **PASS** |

---

## 4. Verification Status & Classification

### Verified Fixes
- Multi-turn customer pronoun/follow-up resolution in `src/lib/ai/authorization.ts` & `src/lib/ai/tools.ts` (verified via live 10-turn Gemini+Geniffy run and `tests/phase2-conversational-reliability.test.ts`).
- Payment amount regexes for `"Record a ₹500 payment"` / `"Record another ₹300 cash payment"` (verified live & unit-tested).
- Order correction on single-item orders without repeating product name (`"Actually, he only wanted 1L."`) (verified live & unit-tested).
- Rename continuity check preventing duplicate customer creation when referencing an old name in-session (verified in `tests/phase2-conversational-reliability.test.ts`).
- `payment_correct` safe reversal/adjustment in local store mode (verified in `tests/phase2-conversational-reliability.test.ts`).
- `buildGeminiContents` 30-message window, `conversations.updated_at` updates in `appendChatMessage`, and transient `fetch` retry in `runGeminiToolLoop` (verified via live run + unit tests).
- Full Vitest suite (`8 passed | 2 skipped`, `59 passed | 17 skipped`), `tsc --noEmit`, `npm run lint`, and `npm run build` all pass.

### Partially Verified Fixes
- `correctPaymentAmount` Supabase path (`src/lib/db/repository.ts`): Typechecked and built cleanly, but not executed against a live Supabase Postgres instance.
- `ChatAssistant.tsx` conversation switcher dropdown (`<select>`): Typechecked, linted, and built cleanly in Next.js production build, but not clicked through in a live browser session.

### Unverified Behavior & Remaining Blockers
- `tests/postgres-concurrency.test.ts` (15 tests) and `tests/live-ai-geniffy.test.ts` (2 tests) were skipped in the default `npm test` run (`postgres-concurrency` requires a live Postgres test database with `RUN_POSTGRES_CONCURRENCY`).
- Live Vercel deployment (`https://dhandly.vercel.app/`) was not redeployed or probed post-fix (per strict rules: no production deployment without explicit approval).

---

## 5. Quality Scorecard

| Dimension | Score | Notes |
|---|---|---|
| Conversation understanding | **9 / 10** | All 10 realistic turns + follow-up pronouns understood accurately |
| Customer resolution | **9 / 10** | Disambiguates similar names, tracks renames, resolves single active subject |
| Order accuracy | **9 / 10** | Atomic create/correct/cancel/add-item with stock & tax reconciliation |
| Payment accuracy | **9 / 10** | Partial, advance/overpayment, and safe reversal/adjustment supported |
| Correction handling | **9 / 10** | Order quantity and payment corrections reconcile ledger & invoices |
| Conversation history | **8.5 / 10** | `updated_at` fixed, 30-turn window, switcher UI added (browser click-through pending) |
| Cross-task context | **8.5 / 10** | Context & Geniffy scoping isolate customers cleanly |
| Error recovery | **8.5 / 10** | Transient `429`/`503`/`ECONNRESET` retry + persisted assistant error message |
| Data integrity | **9.5 / 10** | Phase 1 idempotency, lease fencing, and current-message financial gates preserved |
