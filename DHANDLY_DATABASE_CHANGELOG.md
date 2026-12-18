# DHANDLY — Database Changelog

## `0001_dhandly_schema.sql` (Applied in Live Supabase)
- Created 19 core tables (`shops`, `shop_members`, `business_settings`, `customers`, `categories`, `products`, `orders`, `order_items`, `invoices`, `invoice_items`, `payments`, `stock_movements`, `expenses`, `reminders`, `conversations`, `chat_messages`, `activity_logs`, `idempotency_keys`, `geniffy_memory_refs`), `customer_balances_v`, `create_order_tx`, and RLS policies.

## `0002_admin_and_roles.sql` (Applied in Live Supabase)
- Added `shops.status`, `shops.is_active`, and `platform_admins` with RLS.

## `0003_wholesale_erp_upgrade.sql` (Hardened; Pending Manual Execution in Supabase SQL Editor)
- **Migration Re-run Safety:** All `CREATE POLICY` statements preceded by `DROP POLICY IF EXISTS`; constraints wrapped in `DO $$ ... END $$;` blocks; view updated with `CREATE OR REPLACE VIEW`.
- **Cross-Shop Integrity:** Added composite unique indexes (`uq_customers_shop_id`, `uq_products_shop_id`, `uq_invoices_shop_id`, `uq_returns_shop_id`, `uq_suppliers_shop_id`, `uq_purchases_shop_id`) and composite foreign keys `(shop_id, <entity_id>)` on all child tables (`customer_ledger_entries`, `returns`, `return_items`, `purchases`, `purchase_items`, `supplier_payments`, `supplier_ledger_entries`).
- **Ledger History Preservation:** Enforced `ON DELETE RESTRICT` on `customer_ledger_entries.customer_id`, `supplier_ledger_entries.supplier_id`, `returns.customer_id`, `returns.invoice_id`, `purchases.supplier_id`, and `supplier_payments.supplier_id`.
- **Reconciled Balance View:** Replaced `customer_balances_v` to reconcile `opening_due + total_billed - opening_advance - total_paid - total_returns` while preserving all original `0001` column names.
- **Transactional RPC:** Added `cancel_invoice_tx(p_shop_id, p_invoice_id, p_reason, p_user_id)` with `FOR UPDATE` locking and atomic stock + ledger reversal.

## `0004_p0_financial_safety_rpcs.sql` (Verified on CI PostgreSQL 16.16 & PGlite; Pending Production Migration)
- **Idempotency Constraint:** Added unique constraint/index on `idempotency_keys (shop_id, key)` and `operation` column.
- **Transactional RPCs:** Added `record_payment_tx`, `correct_order_item_tx`, and `create_product_return_tx`, and hardened `create_order_tx` with lock-first `ON CONFLICT DO NOTHING` idempotency claims, required non-empty `p_idempotency_key`, cross-operation key rejection, `FOR UPDATE` row locking, and `service_role`-only execution grants (`REVOKE ALL FROM PUBLIC, anon, authenticated`).

## `0005_strict_replay_protection.sql` (Verified on CI PostgreSQL 16.16 & PGlite; Pending Production Migration)
- **Payload Fingerprinting:** Added `payload_hash` and `updated_at` columns to `idempotency_keys`. Updated `create_order_tx`, `record_payment_tx`, `correct_order_item_tx`, and `create_product_return_tx` to compute and compare canonical SHA-256 `payload_hash` values atomically in PostgreSQL:
  - Same key + same `payload_hash` -> returns stored JSON with `"idempotentReplay": true`.
  - Same key + different `payload_hash` -> raises `Idempotency conflict` without mutating financial or stock state.
- **Persistent Request-Level Locks:** Created `public.chat_request_locks` (`shop_id`, `message_id`, `conversation_id`, `user_id`, `status`, `response_json`, `error_message`, `created_at`, `updated_at`, `PRIMARY KEY (shop_id, message_id)`) with RLS enabled and `service_role`-only policies/grants to enforce single-execution per `(shop_id, message_id)` across stateless serverless instances.

## `0006_phase1_final_closure.sql` (Verified on CI PostgreSQL 16.16 & PGlite; Pending Production Migration)
- **Lease & Fencing Ownership (`chat_request_locks`):** Added `lease_token` (`uuid`), `lease_expires_at` (`timestamptz`), and `fence_version` (`bigint`) to `public.chat_request_locks`, plus atomic `service_role`-only RPCs `claim_chat_request_tx`, `mark_chat_request_mutated_tx`, `complete_chat_request_tx`, and `fail_chat_request_tx` so stale/displaced workers are fenced out and interrupted turns with committed mutations fail closed.
- **Atomic Expense Idempotency:** Added `create_expense_tx(...)` with required `p_idempotency_key`, lock-first `idempotency_keys` claim, canonical SHA-256 `payload_hash` verification, and `service_role`-only grant.
- **Atomic Customer Creation Inside Orders:** Replaced 9-arg `create_order_tx` with 10-arg `create_order_tx(..., p_new_customer_name text DEFAULT NULL)` so new customers are created inside the same order transaction (rolling back cleanly on stock/validation failure) and retries matching by `(shop_id, lower(name))` replay without creating duplicate customers.

## `0007_phase2_invoice_cancel_hardening.sql` & `0008_phase2_add_order_item.sql` (Verified on PGlite; Pending Production Migration)
- Hardened `cancel_invoice_tx` with required `idempotency_key`, SHA-256 `payload_hash`, and linked-order cancellation.
- Added `add_order_item_tx` for atomic item additions to active orders/invoices with tax/discount/stock/ledger recalculation.

## `0009_phase3_financial_hardening.sql` (Verified on PGlite; Pending Production Migration)
- **Atomic Payment Correction (`correct_payment_tx`):** Tracks net effective payment amount across repeated corrections (`orig.amount + SUM(adjustments)`), prevents over-reversal, reconciles `invoices.paid_amount`/`status`, and queries `customer_balances_v` with `idempotency_keys` + SHA-256 `payload_hash`.
- **Atomic ERP RPCs:** Added `create_standalone_invoice_tx`, `create_purchase_tx`, `record_supplier_payment_tx`, `set_opening_balance_tx`, and `adjust_stock_tx`, all `SECURITY DEFINER`, `service_role`-only, with `FOR UPDATE` row locks.
- **Order Item Removal (`correct_order_item_tx`):** Supports `p_new_quantity = 0` on multi-item orders (rejects removing the sole remaining item).
- **Conditional Unique Customer Name Index:** Safely adds `uq_customers_shop_lower_name` when no duplicate customer names exist.

## `0010_phase3_mandatory_idempotency.sql` (Verified on PGlite; Pending Production Migration)
- **Mandatory DB-Level Idempotency:** Replaces `set_opening_balance_tx` and `adjust_stock_tx` to reject `NULL`, empty, or whitespace-only `p_idempotency_key` values at the PostgreSQL boundary, enforcing `idempotency_keys` claim + SHA-256 `payload_hash` conflict protection and `service_role`-only grants.

## `0011_schema_readiness_check.sql` through `0015_enforce_no_rpc_overloads.sql` (Verified on PGlite; Pending Production Migration)
- **`0011_schema_readiness_check.sql`:** Adds read-only `public.check_schema_readiness()` (`SECURITY DEFINER`, `service_role`-only) for `/api/health` to verify 19 tables, `customer_balances_v`, 6 critical columns, and 17 RPCs in a single round trip without mutating data.
- **`0012_harden_schema_readiness_signatures.sql`:** Hardens `check_schema_readiness()` to verify RPC argument/return signatures and `service_role`-only grants.
- **`0013_harden_schema_readiness_catalog_oids.sql`:** Upgrades `check_schema_readiness()` to `SET search_path = pg_catalog, public` with `pg_catalog.*` qualification and ordered `pg_proc.proargtypes` OID + `prorettype` checks.
- **`0014_harden_public_acl_check.sql`:** Replaces `PUBLIC` check with explicit `pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner)))` (`grantee = 0`, `EXECUTE`) alongside `anon`, `authenticated`, and `service_role`.
- **`0015_enforce_no_rpc_overloads.sql`:** Enforces `v_total_name_count = 1 AND v_match_count = 1` for all 17 critical RPCs in `public`, rejecting any unexpected same-name overload.
