# DHANDLY — Wholesale ERP Upgrade QA Report

**Upgrade Commit:** Pending push (follows `ceb25f0c16b32095f403d092a11f7446c3eb6c48`)  
**Scope:** Phases 0–6 Wholesale ERP + AI-First Business OS Upgrade  

---

## 1. Summary of Implemented Phases

- **Phase 0 (Baseline & Plan):** Audited existing routes, schema, AI tools, and created [DHANDLY_UPGRADE_PLAN.md](DHANDLY_UPGRADE_PLAN.md).
- **Phase 1 (Financial Foundation):** Created `0003_wholesale_erp_upgrade.sql` with `customer_ledger_entries`, opening balance (`due`/`advance`/`none` with duplicate-init guard), paise-based `calculateInvoice()` engine, and `advance_balance` reconciliation.
- **Phase 2 (Pro Invoicing, PDF & Returns):** Built `ProInvoicesModule`, `POST /api/invoices`, `POST /api/invoices/[id]` cancellation reversal, `GET /api/invoices/[id]/pdf` using `pdf-lib` (genuine `%PDF-` A4 binary), and `ReturnsModule` (`GET/POST /api/returns`) with original-invoice quantity validation and conditional stock restoration.
- **Phase 3 (Inventory, Suppliers & Purchases):** Added `POST /api/inventory` (mandatory reason), `suppliers`, `purchases`, `purchase_items`, `supplier_payments`, `supplier_ledger_entries`, and `SuppliersPurchasesModule`.
- **Phase 4 (Expenses, Reports & Settings):** Extended `expenses` (`vendor`, `reference_number`, `notes`, `PATCH` audit), `reports/service.ts` (revenue, advances, returns, purchases, supplier dues, inventory valuation), and `business_settings`.
- **Phase 5 (AI Tools):** Added `customer_advance_get`, `customer_ledger_get`, `supplier_dues_get`, and `invoice_pdf_link` to `tools.ts` and `engine.ts`.
- **Phase 6 (UI/UX & Regression):** Added `CustomerProfileView` (6 tabs + ledger CSV export), `ProInvoicesModule`, `ReturnsModule`, `SuppliersPurchasesModule`, and `tests/erp-upgrade.test.ts` (Cases 1–8).

---

## 2. Database Migration Note for Live Supabase

`supabase/migrations/0003_wholesale_erp_upgrade.sql` must be executed in the Supabase SQL Editor on `redykwktwjmqduumqyjb` before deploying these new tables/columns to live production traffic.
