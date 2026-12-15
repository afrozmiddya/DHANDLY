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
