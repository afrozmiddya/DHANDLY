# DHANDLY — Wholesale ERP Feature Matrix

| Module | Feature | Verification Status | Notes |
|---|---|---|---|
| **Customers** | Directory, Search, CSV Export | **Unit Tested + Locally Verified** | Live Supabase DB verified on `0001`/`0002` |
| **Customers** | Customer Profile (6 Tabs) | **Unit Tested** | Requires `0003` migration for live Supabase ledger/returns |
| **Customers** | Opening Balance (Due / Advance / Zero) | **Unit Tested** | Duplicate-init blocked (`CONFLICT`); requires `0003` on Supabase |
| **Customers** | Auditable Running Ledger & CSV Export | **Unit Tested** | Requires `0003` on Supabase |
| **Customers** | Advance Balance Tracking | **Unit Tested** | Reconciled via `customer_balances_v` in `0003` |
| **Invoices** | Pro Invoice Builder (Discounts, Tax, Charges, Advance) | **Unit Tested** | Integer paise `calculateInvoice()`; requires `0003` on Supabase |
| **Invoices** | Genuine A4 PDF Download (`%PDF-`, multi-page) | **Unit Tested (35-item multi-page PDF)** | Verified `%PDF-` signature & page count >= 2 |
| **Invoices** | Invoice Cancellation with Stock & Ledger Reversal | **Unit Tested** | `cancel_invoice_tx` RPC in `0003` |
| **Returns** | Multi-Product Return, Qty Validation & Refund/Advance | **Unit Tested** | Prevents over-return & double credit; requires `0003` on Supabase |
| **Inventory** | Stock Movement Ledger & Reason-Required Adjustments | **Unit Tested + Locally Verified** | `POST /api/inventory` requires non-empty `reason` |
| **Suppliers & Purchases** | Supplier Directory, Purchases & Ledger | **Unit Tested** | Composite same-shop FKs in `0003` |
| **Expenses** | Create, Auditable Edit, Vendor & Reference | **Unit Tested + Locally Verified** | Extended fields require `0003` on Supabase |
| **Reports** | Real DB KPIs & Valuation | **Unit Tested + Locally Verified** | Graceful fallback when `0003` not yet applied |
| **Settings** | Business Profile, GSTIN, Invoice Prefix/Seq, Terms, Footer | **Unit Tested + Locally Verified** | Extended fields require `0003` on Supabase |
| **AI & Geniffy** | `customer_advance_get`, `customer_ledger_get`, `supplier_dues_get`, `invoice_pdf_link` | **Live Gemini + Geniffy Verified** (existing tools) / **Typechecked** (new tools) | — |
