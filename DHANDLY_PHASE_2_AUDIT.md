# DHANDLY — Phase 2 Product Completion Audit

- **Repository:** `https://github.com/afrozmiddya/DHANDLY`
- **Branch:** `fix/p0-remediation-phase-1`
- **Audited Commit:** `b0b360b6401509316eccfe46788cc5eb2e8f2f2b` (Phase 1 Code Commit: `d8fe5f99d2a8a1cb62894c6fe2c8f32e3fe6a16b`)
- **Live URL:** `https://dhandly.vercel.app/` *(Phase 1 branch not yet merged/deployed; production Supabase still awaits migrations `0003`–`0006`)*

---

## 1. Executive Summary

Phase 1 successfully locked down **financial atomicity, idempotency, lease-fenced request ownership, payload fingerprinting, current-message-only financial authorization, and multi-connection PostgreSQL 16 concurrency**.

However, inspecting the actual source code across `src/lib/ai/engine.ts`, `src/lib/ai/tools.ts`, `src/lib/geniffy/memory.ts`, `src/lib/db/repository.ts`, and `src/app/api/*` shows that **several essential daily shop-owner conversational workflows are still missing or partially implemented** for Buildathon 2026 PS-02 evaluation:

- **0 new P0 code defects** in the Phase 1-hardened local/CI codebase (the only P0 blocker is operational: applying migrations `0003`–`0006` to production Supabase before launch).
- **5 P1 findings** (missing `customer_update`, `order_cancel`/`invoice_cancel`, and `order_add_item` AI tools; `customer_ledger`/`customer_advance` failing on UUID & ambiguous names; multi-turn customer detection & Geniffy scoping on pronoun follow-ups).
- **4 P2 findings** (raw error mapping returning HTTP `500` instead of `400`/`404` in `createOrderTransaction`; `POST /api/orders` running `logActivity`/`saveCustomerMemory` on `idempotentReplay`; `report.daily_collections` summary quoting `totalOutstanding` instead of collection-list total; UI/chat formatting for raw Zod/RPC errors).
- **1 P3 finding** (minor cosmetic polish in error/empty-state copy).

---

## 2. Audit of the 12 Core Workflows

| # | Workflow | Status | Evidence & Current Behaviour |
|---|---|---|---|
| 1 | Create, search, update, and identify customers | **PARTIAL (P1)** | `customer_search`, `customer_create`, and `PATCH /api/customers/[id]` exist, but **`customer_update` AI tool is missing** (`src/lib/ai/engine.ts:317-369`). `execCustomerLedgerGet` (`tools.ts:920`) and `execCustomerAdvanceGet` (`tools.ts:902`) call `listCustomersWithAdvances(shopId, query)` which fails on UUIDs and silently picks `all[0]` on ambiguous matches. |
| 2 | Create orders with partial or full payments | **WORKING** | `execOrderCreate` + `create_order_tx` (`0006`) atomically create customer (if new), order, invoice, payment, stock movements, and ledger entries with `payload_hash` idempotency. *(Note: `POST /api/orders` `route.ts:52-70` lacks `if (!result.idempotentReplay)` around `logActivity`/`saveCustomerMemory`, classified P2).* |
| 3 | Correct mistaken orders without corrupting invoices, stock, or balances | **PARTIAL (P1)** | `order_correct` (`execOrderCorrect` + `correct_order_item_tx`) atomically updates existing item quantity, GST/discounts/charges, stock, and ledger. **Missing:** an `order_add_item` / `order_update` tool for adding a *new* item to an existing order (`"Add 5 kg rice to his order"`). |
| 4 | Cancel orders with correct financial and inventory reversals | **PARTIAL (P1)** | `cancelInvoice` / `cancel_invoice_tx` (`0003`) and `POST /api/invoices/[id]` exist in backend/UI, but **`order_cancel` / `invoice_cancel` AI tool is completely missing** from `src/lib/ai/engine.ts` and `src/lib/ai/tools.ts`. |
| 5 | Record incoming payments safely | **WORKING** | `execPaymentRecord` + `record_payment_tx` + `validatePaymentAuthorization` enforce explicit customer/amount/intent, FIFO invoice allocation, advance credit, and idempotency. |
| 6 | Handle returns and remaining returnable quantities | **WORKING** | `execReturnCreate` + `create_product_return_tx` + `validateReturnAuthorization` enforce remaining returnable qty, stock restoration, ledger/advance credit, and concurrency safety. |
| 7 | Repeat previous customer orders using contextual memory | **PARTIAL (P1)** | `order_repeat` + `confirmRepeatOrder` (`confirmationToken` + `repeat-confirm-<token>`) is server-bound and replay-safe. However, on pronoun follow-ups (`"Give her the same order again"`), `detectCustomerFromMessage` (`engine.ts:451`) only scans the current message, so `matchedCustomer` is `null` and Geniffy memory is not customer-scoped. |
| 8 | Handle ambiguous customer names and conflicting instructions | **WORKING (with P1 gap on ledger/advance)** | `order.create`, `payment.record`, `order.correct`, and `return.create` return `needs_clarification` on multiple matches or conflicting instructions. `customer.ledger` & `customer.advance` still silently pick `all[0]` (`tools.ts:906, 924`). |
| 9 | Understand follow-up messages and conversation history | **PARTIAL (P1)** | `buildGeminiContents` (`engine.ts:371-403`) now passes up to 12 prior turns safely while keeping `ctx.userMessage` as the sole financial authorization source. However, `detectCustomerFromMessage` (`engine.ts:451`) and `retrieveScopedMemory` still ignore prior-turn customer context, and missing `customer_update`/`order_cancel` tools block common follow-ups. |
| 10 | Generate daily delivery, collection, and outstanding-dues reports | **PARTIAL (P2)** | `report.dues`, `report.sales`, and `report.daily_deliveries` are accurate. `execReportDailyCollections` (`tools.ts:848-855`) prints `summary.kpis.totalOutstanding` instead of the sum of `summary.todaysCollections`. |
| 11 | Maintain customer and shop memory isolation | **WORKING (with P1 gap)** | `filterScopedMemories` strips `[customer:<otherId>]` lines when `targetCustomerId` is known; shop spaces are isolated per `shop.geniffy_space_id`. When `targetCustomerId` is `undefined` (follow-up pronouns), untagged/multi-customer shop briefing lines can still surface. |
| 12 | Recover safely from network failures and repeated requests | **WORKING** | Persistent `messageId`, `chat_request_locks` with `lease_token` + `lease_expires_at > now()` fencing, `payload_hash` fingerprinting, and server-bound `confirmationToken` cover chat, orders, payments, returns, corrections, expenses, and repeat orders. |

---

## 3. Prioritized Findings Register

### P0 — Operational / Production Readiness Blocker
- **P2-OP-01 (P0 Operational):** Production Supabase (`redykwktwjmqduumqyjb.supabase.co`) has not yet received migrations `0003_wholesale_erp_upgrade.sql`, `0004_p0_financial_safety_rpcs.sql`, `0005_strict_replay_protection.sql`, and `0006_phase1_final_closure.sql`, and `fix/p0-remediation-phase-1` is not yet merged/deployed. *(No code fix needed — deployment/migration runbook step after Phase 2 completion.)*

### P1 — Essential Business Workflows & Conversational Reliability
- **P2-F01 (P1): Missing `customer_update` AI Tool**
  - **Evidence:** `src/lib/ai/engine.ts:317-369` (`executeNamedTool` has `customer_search`, `customer_create`, no `customer_update`); `src/app/api/customers/[id]/route.ts` already implements `PATCH`.
  - **Current:** Shop owner cannot rename a customer, add/change phone, or update address via chat.
  - **Expected:** `customer_update` tool resolves customer safely (clarifying if ambiguous), updates name/phone/address/notes via repository, and logs activity.
- **P2-F02 (P1): Missing `order_cancel` / `invoice_cancel` AI Tool**
  - **Evidence:** `src/lib/ai/engine.ts:317-369`; `src/lib/db/erp-repository.ts` (`cancelInvoice` / `cancel_invoice_tx` exists).
  - **Current:** Asking `"Cancel Rahul's last order"` or `"Void invoice INV-..."` fails or triggers wrong tools.
  - **Expected:** `invoice_cancel` / `order_cancel` AI tool with explicit authorization check against `ctx.userMessage`, ambiguity disambiguation when multiple active orders/invoices exist, and atomic `cancel_invoice_tx` reversal.
- **P2-F03 (P1): Missing `order_add_item` AI Tool for Adding Items to an Existing Order**
  - **Evidence:** `src/lib/ai/tools.ts` has `execOrderCreate` and `execOrderCorrect` (quantity edit only), no tool to append a new line item to an existing open order.
  - **Current:** `"Add 5 kg rice to Rahul's order"` forces the LLM to create a duplicate second order.
  - **Expected:** Atomic `add_order_item_tx` RPC + `order_add_item` AI tool (with `payload_hash` idempotency and current-message authorization) that appends the item to the existing order/invoice, recalculates totals/GST/status, deducts stock, and records ledger debit.
- **P2-F04 (P1): `customer.ledger` & `customer.advance` Fail on UUIDs and Silently Guess on Ambiguity**
  - **Evidence:** `src/lib/ai/tools.ts:897-935` (`listCustomersWithAdvances(ctx.shop.id, query)` instead of `resolveCustomer`, picking `all[0]`).
  - **Current:** Passing a customer UUID returns `"not found"`; ambiguous names return `all[0]`'s ledger/advance.
  - **Expected:** Use `resolveCustomer` first (returning `needs_clarification` on multiple matches, matching UUIDs/names/phones), then fetch advance/ledger for the resolved customer ID.
- **P2-F05 (P1): Context-Aware Customer Detection & Geniffy Scoping on Pronoun Follow-Ups**
  - **Evidence:** `src/lib/ai/engine.ts:451-455` (`detectCustomerFromMessage` scans only `params.message`).
  - **Current:** Follow-ups like `"Give her the same order again"` fail to scope Geniffy retrieval to the customer discussed in the prior turn.
  - **Expected:** When `detectCustomerFromMessage` finds no customer in the current message, inspect the immediately preceding conversation turns (only if unambiguous — 1 distinct customer) purely as a read-only Geniffy/lookup hint, **never** as financial mutation authorization.

### P2 — Usability, Error Mapping & Product Completeness
- **P2-F06 (P2): `createOrderTransaction` Maps `NOT_FOUND` / Invalid UUID Errors to HTTP `500`**
  - **Evidence:** `src/lib/db/repository.ts:765-777`, `src/lib/api-response.ts:27-28`.
  - **Current:** Missing customer/product or invalid UUID syntax throws plain `Error` -> HTTP `500`.
  - **Expected:** Map `"not found in shop"` -> `DhandlyError(..., "NOT_FOUND")` (404) and `"invalid input syntax for type uuid"` / validation errors -> `DhandlyError(..., "VALIDATION")` (400).
- **P2-F07 (P2): `POST /api/orders` Duplicates `logActivity` and `saveCustomerMemory` on `idempotentReplay`**
  - **Evidence:** `src/app/api/orders/route.ts:52-70`.
  - **Current:** `logActivity` and `saveCustomerMemory` execute unconditionally even when `result.idempotentReplay === true`.
  - **Expected:** Guard both side effects with `if (!result.idempotentReplay)` and return HTTP `200` on replay (`201` on creation).
- **P2-F08 (P2): `report.daily_collections` Summary Text Uses `totalOutstanding` Instead of Collection List Total**
  - **Evidence:** `src/lib/ai/tools.ts:848-855`.
  - **Current:** Reports `summary.kpis.totalOutstanding` even when `todaysCollections` is a subset.
  - **Expected:** Compute `collectionTotal` by summing `summary.todaysCollections` amounts.
- **P2-F09 (P2): Sanitize Raw Zod / Database Error Messages in Chat Tool Replies**
  - **Evidence:** `src/lib/ai/engine.ts:425-430`.
  - **Current:** Raw `ZodError` JSON or internal error strings can surface in `actionResult.summary`.
  - **Expected:** Format `ZodError` into concise human-readable field messages before returning to the LLM/user.

### P3 — Cosmetic Improvements
- **P2-F10 (P3): Consistent INR Currency & Empty-State Formatting in Chat Summaries**
  - Minor formatting polish for tool summaries when lists are empty (`0` items).
