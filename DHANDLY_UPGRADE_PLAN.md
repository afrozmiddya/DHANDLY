# DHANDLY — Wholesale ERP + AI-First Business OS Upgrade Plan

**Baseline Commit:** `ceb25f0c16b32095f403d092a11f7446c3eb6c48` (`main`)  
**Target:** Upgrade DHANDLY into a complete wholesale ERP + AI-first Business OS while preserving all existing auth, RLS, Supabase, Geniffy, Gemini, and admin functionality.

---

## 1. Phase 0 — Baseline Audit & Feature-Gap Summary

### What Already Works (Preserve)
- Next.js 15 App Router + TypeScript + Tailwind CSS v4.
- Routes: `/` (Landing), `/login`, `/app` (Shop Owner Workspace), `/admin` (Admin Console).
- Supabase Auth + `requireShopContext()` / `requireAdminContext()` + RLS (`public.is_shop_member`).
- Core tables (`0001_dhandly_schema.sql`, `0002_admin_and_roles.sql`): `shops`, `shop_members`, `business_settings`, `customers`, `categories`, `products`, `orders`, `order_items`, `invoices`, `invoice_items`, `payments`, `stock_movements`, `expenses`, `reminders`, `conversations`, `chat_messages`, `activity_logs`, `idempotency_keys`, `geniffy_memory_refs`, `platform_admins`.
- `create_order_tx` PostgreSQL RPC + `customer_balances_v` view.
- Geniffy scoped memory (`shop_<id>`, `customer_<id>`) + Gemini `gemini-3.5-flash-lite` tool loop (`thoughtSignature` preserved).

### Key Gaps Identified (To Implement in Phases 1–6)
1. **Financial Foundation & Customer Ledger (Phase 1):**
   - No `customer_ledger_entries` table for auditable running balances (`opening_due`, `opening_advance`, `invoice_debit`, `payment_credit`, `return_credit`, `advance_applied`, `payment_reversal`, `invoice_cancellation`, `manual_adjustment`).
   - No customer `advance_balance`, `opening_balance`, `email`, `shipping_address`, `business_name`, `gstin`, `customer_type`, `is_active` fields.
   - No server-side `advance_used` allocation on invoices or customer profile detail view with 6 tabs.
2. **Pro Invoicing, Genuine PDF & Returns (Phase 2):**
   - Invoices lack line-item discounts, invoice-level discount, configurable GST/tax, additional charges, payment terms, notes, `draft`/`issued`/`overdue`/`cancelled` transitions, cancellation with stock/ledger reversal, and genuine downloadable A4 PDF (`pdf-lib`) + thermal receipt layout.
   - No `returns` / `return_items` module (partial/multi-product returns, validation against original invoice quantities, refund vs advance credit, conditional stock restoration).
3. **Inventory, Categories, Suppliers & Purchases (Phase 3):**
   - Products lack `barcode`, `description`, `wholesale_price`, `tax_rate`, `default_discount`, `category_name`, `stock_valuation`, and explicit adjustment reasons.
   - No `suppliers`, `purchases`, `purchase_items`, `supplier_payments`, `supplier_ledger_entries` tables/APIs/UI.
4. **Expenses, Reports & Business Settings (Phase 4):**
   - Expenses lack `vendor`, `reference_number`, `notes`, edit/audit/reversal, and CSV export.
   - Reports lack date-range filters, top products, top customers, purchases/returns/gross-profit/inventory-valuation breakdowns, and CSV/printable exports.
   - Business settings lack `business_name`, `logo_url`, `email`, `website`, `gstin`, `timezone`, `invoice_next_number`, `default_payment_terms`, `invoice_footer`, `return_policy`, `default_low_stock_threshold`.
5. **AI Chat & Geniffy Tools (Phase 5):**
   - Add Zod-validated tools for customer advance/ledger queries, invoice creation (with confirmation gate), return recording, stock adjustment (with confirmation gate), supplier dues, and PDF link generation.
6. **UI/UX & Comprehensive QA (Phase 6):**
   - Mobile-friendly card/table layouts without horizontal overflow, full financial test suite (Cases 1–6), typecheck, lint, and production build.

---

## 2. Database Migration Plan (`0003_wholesale_erp_upgrade.sql`)

All changes are additive (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) so existing seeded data and production tables remain intact:
- Extend `customers`, `products`, `invoices`, `invoice_items`, `payments`, `expenses`, `business_settings`.
- Add `customer_ledger_entries` (immutable financial ledger).
- Add `returns` & `return_items`.
- Add `suppliers`, `purchases`, `purchase_items`, `supplier_payments`, `supplier_ledger_entries`.
- Enable RLS (`public.is_shop_member(shop_id)`) on all new tables.
- Update `customer_balances_v` (or add `customer_financial_summary_v`) to compute `total_invoiced`, `total_paid`, `total_returns`, `opening_due`, `opening_advance`, `outstanding_balance`, `advance_balance`.
