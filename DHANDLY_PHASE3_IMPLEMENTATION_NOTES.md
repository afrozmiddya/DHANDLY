# DHANDLY — Phase 3 Implementation Notes

**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`  
**Branch:** `fix/p0-remediation-phase-1` (`efa5306`)  
**Audience:** Engineering notes for the Phase 3 implementation batch. Planning reference only; no code modified in this task.

---

## 1. Files Likely Requiring Modification in Phase 3

| File | Planned Scope |
|---|---|
| `supabase/migrations/0009_phase3_financial_hardening.sql` *(new)* | `correct_payment_tx` (with net-amount adjustment tracking), `create_standalone_invoice_tx`, `create_purchase_tx`, `record_supplier_payment_tx`, `set_opening_balance_tx`, `adjust_stock_tx`, `remove_order_item_tx` (or `0`-qty branch in `correct_order_item_tx`), all `SECURITY DEFINER`, `service_role`-only, `FOR UPDATE` locking, `idempotency_keys` + SHA-256 `payload_hash` |
| `src/lib/db/repository.ts` | Call `correct_payment_tx` in `correctPaymentAmount` (removing broken `.from("customer_balances")` query); track net effective payment amount in local store; map `NOT_FOUND` and invalid UUID syntax in `createOrderTransaction`; validate `conversationId` UUID & ownership in `getOrCreateConversation`; support order item removal |
| `src/lib/db/erp-repository.ts` | Wire `createStandaloneInvoice`, `createPurchase`, `recordSupplierPayment`, `setCustomerOpeningBalance`, and `adjustProductStock` to `0009` RPCs in Supabase mode and add local-store idempotency parity; add duplicate name check in `updateCustomerDetails` |
| `src/lib/geniffy/memory.ts` | Strip all `[customer:...]` tagged lines when `targetCustomerId` is `undefined` in `filterScopedMemories` |
| `src/lib/ai/authorization.ts` | Tighten `findSingleCustomerInPriorContext` against cross-customer switching & unknown customer names; fix `hasExplicitPaymentAmount` `,` / `\band\b` clause splitting and `?` question rejection; add authorization for `order_remove_item` |
| `src/lib/ai/tools.ts` | Update `execPaymentCorrect` to display net effective payment amounts; fix `execReportDailyCollections` collection sum; enforce RBAC role checks on restricted tools; verify `confirmationToken` & `additionalItems` in `execOrderRepeat`; support `order_remove_item` |
| `src/lib/ai/engine.ts` | Load `priorMessages` before customer detection & Geniffy retrieval; stop OpenAI `generateText` loop on `needs_clarification`; format `ZodError` concisely; report committed actions honestly in `catch (err)`; delimit untrusted customer/memory data & remove silent 25-product blind spot |
| `src/lib/auth/context.ts` | Add `requireShopRole(ctx, allowedRoles)` helper |
| `src/lib/rate-limit.ts` *(new)* | Sliding-window in-memory / store-backed rate limiter for `/api/chat` and mutating endpoints |
| `src/app/api/chat/route.ts` | Apply rate limiter; verify `confirmationToken` against persisted `chat_messages`; persist confirmation failures; return `400`/`404` on invalid/foreign `conversationId` |
| `src/app/api/orders/route.ts`, `payments/route.ts`, `returns/route.ts` | Guard `logActivity` and Geniffy memory writes with `if (!result.idempotentReplay)` and return `200` on replay |
| `src/app/api/invoices/route.ts`, `purchases/route.ts`, `suppliers/route.ts`, `inventory/route.ts` | Require/propagate `idempotencyKey`, enforce RBAC on sensitive actions, guard replay `logActivity` |
| `src/app/api/customers/[id]/route.ts`, `settings/route.ts`, `products/route.ts`, `expenses/route.ts`, `invoices/[id]/route.ts` | Enforce RBAC (`owner`/`manager`), duplicate customer name check (`409`), and email Zod validation (`400`) |
| `src/components/ChatAssistant.tsx`, `ErpModules.tsx`, `StructuredModules.tsx` | Forward `additionalItems` in `handleConfirmRepeat`; suppress retry button on `409 CONFLICT` already-mutated turns; stabilize UI form `idempotencyKey` across retries |
| `src/app/api/health/route.ts` | Optional safe schema/migration readiness flag without exposing secrets |
| `tests/postgres-integration.test.ts`, `tests/postgres-concurrency.test.ts`, `tests/phase3-*.test.ts` | Add `0009` to migration runners and cover the full Phase 3 QA backlog |

---

## 2. Database Migration & Compatibility Considerations

1. **Sequential Migration Ordering (`0001` → `0009`):**
   - Production Supabase currently has only `0001` and `0002` applied.
   - All RPCs in `0009` must work cleanly when applied sequentially after `0001`–`0008` (verified in PGlite and PostgreSQL 16).
   - Every RPC in `0009` MUST follow the exact Phase 1 security pattern:
     - `LANGUAGE plpgsql SECURITY DEFINER SET search_path = public`
     - `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated;`
     - `GRANT EXECUTE ON FUNCTION ... TO service_role;`
     - Lock-first claim into `public.idempotency_keys` (`ON CONFLICT (shop_id, key) DO NOTHING`) with canonical SHA-256 `payload_hash` check.
2. **Existing Data Compatibility for `payments` Adjustments:**
   - Do NOT alter historical `payments` rows (`amount > 0` check constraint in `0001` must remain untouched).
   - Keep `is_reversal boolean NOT NULL DEFAULT false` and `reference text` pointing to `orig.id::text` so `customer_balances_v` (from `0003`: `SUM(CASE WHEN is_reversal THEN -amount ELSE amount END)`) automatically computes the exact net paid without schema-breaking changes!
   - Wait: verify `payments.reference` type in `0001_dhandly_schema.sql` (`text`) and ensure `correct_payment_tx` queries `reference = orig.id::text` (plus `orig.id` lookup `id = p_payment_id AND shop_id = p_shop_id AND customer_id = p_customer_id AND is_reversal = false`).
3. **Unique Customer Name Index Consideration:**
   - Before adding any `CREATE UNIQUE INDEX uq_customers_shop_lower_name ON public.customers(shop_id, lower(trim(name)))` in `0009`, remember production Supabase might already contain duplicate customer names from before `createCustomer` had a check! Either deduplicate/verify in a pre-check or enforce in application/RPC first and put the strict unique index behind a safe preflight check so `0009` cannot fail on existing data.

---

## 3. Risky Architectural Areas & Edge Cases

1. **Local-Store vs Supabase Parity:**
   - Every new RPC in `0009` has a dual implementation in `local-store` (`src/lib/db/repository.ts` / `erp-repository.ts`) used by Vitest unit/conversational tests (`__dhandlySupabaseSchemaMissing = true`). Any divergence in tax, rounding (`toPaise` / `fromPaise`), invoice status (`unpaid`/`partial`/`paid`), or error codes (`NOT_FOUND` vs `CONFLICT` vs `VALIDATION`) will cause silent production bugs. Test parity explicitly!
2. **Authorization vs Conversational Flexibility Balance:**
   - Loosening `verifyCustomerIdentityInMessage` too much risks cross-customer misattribution (P0); keeping it too strict breaks natural follow-ups. Restricting context resolution to explicit anaphora OR single-active-customer turns—and blocking whenever 2+ customers appeared recently or an unknown name appears in `userMessage`—maintains both safety and usability.
3. **UI `ChatAssistant.tsx` Confirmation Replay:**
   - `handleConfirmRepeat` currently builds `repeat-confirm-${pending.token}` and sends `additionalItems: []`. Storing the exact `additionalItems` (and `draftItems` hash) inside `pendingConfirmation.payload` ensures that confirming `"same order + 2 kg atta"` executes the exact items the user reviewed, and checking `confirmationToken` server-side prevents forged confirmation payloads.
4. **Rate Limiting in Serverless Environments (Vercel):**
   - An in-memory `Map` rate limiter works per warm container / single-node tests, while multi-instance Vercel serverless may not share memory across cold starts. Document this limitation clearly or back `/api/chat` burst protection with a lightweight Supabase/DB check if strict cross-instance enforcement is needed.

---

## 4. Unavailable Access / Unverified Items During Audit

- **Local TCP PostgreSQL 16 server:** `TEST_DATABASE_URL` is not set in this local environment, so `tests/postgres-concurrency.test.ts` (15 tests) could not be executed locally during this audit (last verified on GitHub Actions CI Run `#49569922156` prior to `efa5306`).
- **Live Browser & Production Supabase/Vercel:** Per strict audit rules, production Supabase was not queried/mutated, Vercel was not redeployed, and `ChatAssistant.tsx` UI interactions were audited by code inspection rather than browser automation.
