# DHANDLY — Wholesale ERP Feature Matrix

| Module | Feature | Backend / DB | API Route | UI Module | AI Tool | Automated Test |
|---|---|---|---|---|---|---|
| **Customers** | Directory, Search, CSV Export | `customers`, `erp-repository` | `GET /api/customers` | `CustomersModule` | `customer_search` | Yes |
| **Customers** | Customer Profile (6 Tabs) | `getCustomerProfile` | `GET /api/customers/[id]` | `CustomerProfileView` | — | Yes |
| **Customers** | Opening Balance (Due / Advance / Zero) | `setCustomerOpeningBalance`, `customer_ledger_entries` | `POST /api/customers/[id]` | `CustomerProfileView` | — | Yes |
| **Customers** | Auditable Running Ledger & CSV Export | `listCustomerLedger` | `GET /api/customers/[id]` | `CustomerProfileView` | `customer_ledger_get` | Yes |
| **Customers** | Advance Balance Tracking | `computeCustomerBalances` | `GET /api/customers` | `CustomersModule` | `customer_advance_get` | Yes |
| **Invoices** | Pro Invoice Builder (Discounts, Tax, Charges, Advance) | `calculateInvoice` (paise), `createStandaloneInvoice` | `POST /api/invoices` | `ProInvoicesModule` | `order_create` | Yes |
| **Invoices** | Genuine A4 PDF Download (`%PDF-`) | `generateInvoicePdfBytes` (`pdf-lib`) | `GET /api/invoices/[id]/pdf` | `ProInvoicesModule` | `invoice_pdf_link` | Yes |
| **Invoices** | Invoice Cancellation with Stock & Ledger Reversal | `cancelInvoice` | `POST /api/invoices/[id]` | `ProInvoicesModule` | — | Yes |
| **Returns** | Multi-Product Return, Qty Validation & Refund/Advance | `returns`, `return_items`, `createProductReturn` | `GET/POST /api/returns` | `ReturnsModule` | — | Yes |
| **Inventory** | Stock Movement Ledger & Reason-Required Adjustments | `stock_movements`, `adjustProductStock` | `GET/POST /api/inventory` | `InventoryModule` | `inventory_get` | Yes |
| **Suppliers & Purchases** | Supplier Directory, Purchases, Stock Increase & Ledger | `suppliers`, `purchases`, `supplier_payments`, `supplier_ledger_entries` | `GET/POST /api/suppliers`, `GET/POST /api/purchases` | `SuppliersPurchasesModule` | `supplier_dues_get` | Yes |
| **Expenses** | Create, Auditable Edit, Vendor & Reference | `expenses`, `updateExpenseDetails` | `GET/POST/PATCH /api/expenses` | `ExpensesModule` | `expense_create` | Yes |
| **Reports** | Real DB KPIs (Revenue, Dues, Advances, Returns, Purchases, Valuation) | `getDashboardSummary` | `GET /api/dashboard` | `ReportsModule` | `report_sales`, `report_dues` | Yes |
| **Settings** | Business Profile, GSTIN, Invoice Prefix/Seq, Terms, Footer | `business_settings` | `GET/PATCH /api/settings` | `SettingsModule` | — | Yes |
