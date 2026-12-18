# DHANDLY — Phase 2 Execution Plan

- **Branch:** `fix/p0-remediation-phase-1` (or dedicated `feat/phase-2-product-completion` branched from `d8fe5f99d2a8a1cb62894c6fe2c8f32e3fe6a16b` once Phase 2 implementation begins)
- **Prerequisite:** Phase 1 frozen at `d8fe5f99d2a8a1cb62894c6fe2c8f32e3fe6a16b` (do not weaken any Phase 1 authorization, idempotency, lease-fencing, or RPC security rules).

---

## 1. Highest-Priority Implementation Task

**Single Highest-Priority Task:** **Close the Missing Core Conversational Business Tools (`customer_update`, `invoice_cancel`/`order_cancel`, and `customer.ledger`/`customer.advance` UUID + disambiguation fix).**

Why: Real shopkeepers immediately hit these three gaps in daily use (correcting a misspelled customer name/phone, cancelling a mistaken order/invoice, and checking a customer's ledger/advance after `customer_search`). Fixing them unlocks end-to-end daily khata operations without needing to leave chat for the structured tabs.

---

## 2. Recommended Implementation Order

### Step 1 — Fix `customer.ledger` & `customer.advance` Resolution + `customer_update` AI Tool (P1: P2-F04, P2-F01)
- **Files:** `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`, `src/lib/db/repository.ts`
- **Implementation:**
  1. Refactor `execCustomerLedgerGet` and `execCustomerAdvanceGet` to call `resolveCustomer(ctx.shop.id, args.customerNameOrId)` first, returning `needs_clarification` on ambiguity and `error` when not found, then matching `c.id` in `listCustomersWithAdvances`.
  2. Add `CustomerUpdateSchema` and `execCustomerUpdate` (using `resolveCustomer` + `updateCustomer` from repository, returning `needs_clarification` on ambiguous matches, logging `customer.update` activity).
  3. Register `customer_update` in `GEMINI_FUNCTION_DECLARATIONS`, `executeNamedTool`, and OpenAI `tools` in `src/lib/ai/engine.ts`.

### Step 2 — Add `invoice_cancel` / `order_cancel` AI Tool (P1: P2-F02)
- **Files:** `src/lib/ai/authorization.ts`, `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`
- **Implementation:**
  1. Add `validateCancelAuthorization({ userMessage, customer, allCustomers, targetRef })` requiring explicit cancellation intent (`cancel`, `void`, `delete order`) in `ctx.userMessage`.
  2. Add `OrderCancelSchema` and `execOrderCancel` resolving customer + active order/invoice (returning `needs_clarification` if multiple active invoices exist and no specific order/invoice number was given), calling `ensureActiveLease(ctx)` and `cancelInvoice(ctx.shop.id, invoice.id, reason, ctx.userId)` (backed by `cancel_invoice_tx` in `0003`), and logging activity.
  3. Register `order_cancel` in `engine.ts` (Gemini & OpenAI).

### Step 3 — Add Atomic `add_order_item_tx` & `order_add_item` AI Tool (P1: P2-F03)
- **Files:** `supabase/migrations/0007_phase2_order_add_item.sql`, `src/lib/db/repository.ts`, `src/lib/ai/authorization.ts`, `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`
- **Implementation:**
  1. Add `add_order_item_tx(p_shop_id, p_order_id, p_product_id, p_quantity, p_reason, p_idempotency_key)` (`SECURITY DEFINER`, `service_role`-only, `payload_hash` idempotency, `FOR UPDATE` locks on order/invoice/product) that adds/increments a line item, recalculates invoice totals/status via canonical math, deducts stock, inserts `stock_movements`, and records `customer_ledger_entries` debit.
  2. Mirror in `local-store` + `repository.ts` (`addOrderItem`), add `validateOrderAddItemAuthorization`, and expose `order_add_item` in `tools.ts` & `engine.ts`.

### Step 4 — Context-Aware Read-Only Customer Hint for Pronoun Follow-Ups (P1: P2-F05)
- **Files:** `src/lib/ai/engine.ts`
- **Implementation:**
  1. Add `detectCustomerWithHistoryFallback(shopId, currentMessage, priorMessages)` used **only** for read-only Geniffy memory scoping (`retrieveScopedMemory`) and system-prompt context.
  2. **Strict Guard:** Never pass history-inferred customers into `validatePaymentAuthorization`, `validateOrderAuthorization`, `validateOrderCorrectionAuthorization`, `validateReturnAuthorization`, or `validateCancelAuthorization` — financial mutations must remain 100% authorized by `ctx.userMessage`.

### Step 5 — API Error Mapping, Replay Side-Effect Guard, Collection Summary & Error Formatting (P2: P2-F06..P2-F09)
- **Files:** `src/lib/db/repository.ts`, `src/app/api/orders/route.ts`, `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`
- **Implementation:**
  1. Map `NOT_FOUND` (`404`) and invalid UUID (`400`) in `createOrderTransaction`.
  2. Guard `logActivity` and `saveCustomerMemory` in `POST /api/orders` with `if (!result.idempotentReplay)` and return `200` on replay.
  3. Fix `execReportDailyCollections` summary total to sum `summary.todaysCollections`.
  4. Format `ZodError` cleanly in `runGeminiToolLoop` catch block.

---

## 3. Estimated Scope & Risks

- **Estimated Scope:** ~1 new small migration (`0007_phase2_order_add_item.sql`), ~5–6 modified TypeScript files (`engine.ts`, `tools.ts`, `authorization.ts`, `repository.ts`, `api/orders/route.ts`), and 1 new/extended test suite.
- **Key Risks & Mitigations:**
  1. *Risk:* History-based customer inference accidentally leaking into financial authorization. *Mitigation:* Keep `ctx.userMessage` strictly as `params.message` and cover with negative tests.
  2. *Risk:* `order_add_item` desyncing GST/discounts/invoice status. *Mitigation:* Reuse `calculateInvoice` rules in TypeScript and matching PostgreSQL math in `add_order_item_tx`, tested on PostgreSQL 16.
  3. *Risk:* Production Supabase still lacks `0003`–`0006`. *Mitigation:* Apply `0003` → `0004` → `0005` → `0006` → `0007` in order during release window after Phase 2 sign-off.
