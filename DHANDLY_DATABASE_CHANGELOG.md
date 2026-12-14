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
