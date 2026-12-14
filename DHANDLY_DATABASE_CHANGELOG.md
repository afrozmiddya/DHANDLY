# DHANDLY — Database Changelog

## `0001_dhandly_schema.sql` (Baseline)
- Created 19 core tables (`shops`, `shop_members`, `business_settings`, `customers`, `categories`, `products`, `orders`, `order_items`, `invoices`, `invoice_items`, `payments`, `stock_movements`, `expenses`, `reminders`, `conversations`, `chat_messages`, `activity_logs`, `idempotency_keys`, `geniffy_memory_refs`), `customer_balances_v`, `create_order_tx`, and RLS policies.

## `0002_admin_and_roles.sql` (Admin & RBAC)
- Added `shops.status`, `shops.is_active`, and `platform_admins` with RLS.

## `0003_wholesale_erp_upgrade.sql` (Wholesale ERP Upgrade)
- **Extended `customers`**: `email`, `shipping_address`, `business_name`, `gstin`, `customer_type`, `is_active`, `opening_balance_type`, `opening_balance_amount`, `opening_balance_set`.
- **Extended `products`**: `barcode`, `description`, `category_name`, `wholesale_price`, `tax_rate`, `default_discount`, `image_url`.
- **Extended `invoices` & `invoice_items`**: `discount_percent`, `additional_charges`, `advance_used`, `invoice_date`, `payment_terms`, `notes`, `cancelled_at`, `cancel_reason`, expanded `status` constraint (`draft`, `issued`, `unpaid`, `partial`, `paid`, `overdue`, `cancelled`, `void`), line-item `discount_percent`, `discount_amount`, `tax_rate`, `tax_amount`.
- **Extended `payments`**: `is_reversal`, `reversed_payment_id`.
- **Extended `expenses`**: `vendor`, `reference_number`, `notes`, `receipt_url`, `status`.
- **Extended `business_settings`**: `business_name`, `logo_url`, `address`, `phone`, `email`, `website`, `gstin`, `currency`, `timezone`, `invoice_next_number`, `default_payment_terms`, `invoice_footer`, `return_policy`, `default_low_stock_threshold`.
- **New Tables (with `shop_id` + RLS)**:
  - `customer_ledger_entries` (auditable double-entry-style customer ledger)
  - `returns`, `return_items`
  - `suppliers`, `purchases`, `purchase_items`, `supplier_payments`, `supplier_ledger_entries`
