# Anika Enterprise — Module & Feature Matrix

| Module | Feature | Available | Tested | Notes |
|---|---|---|---|---|
| **Auth & Profile** | Username / Password Login (`/login`) | Yes | Yes | Verified login & loading overlay |
| **Auth & Profile** | Profile Modal & Log Out | Yes | Yes | Shows `Admin` role & `Log Out` |
| **Auth & Profile** | Registration / Password Reset / RBAC Users | No | N/A | Single `Admin` account UI only |
| **Dashboard** | Month & Year Filters | Yes | Yes | `January`–`December`, `2024`–`2026` |
| **Dashboard** | 4 KPI Cards (`Sales`, `Customers`, `Open Inv`, `Outstanding`) | Yes | Yes | Live values rendered |
| **Dashboard** | Monthly Sales Performance Chart | Yes | Yes | Independent Year filter, Apr–Mar axis |
| **Dashboard** | Top 10 Customers Chart | Yes | Yes | X-axis labels overlap on desktop |
| **Dashboard** | Low Stock Alerts Widget | Yes | Yes | `Stock Qty` column clipped horizontally |
| **Products** | Product List & Pagination (20/page) | Yes | Yes | 122 products across 7 pages |
| **Products** | Search by Product Name | Yes | Yes | Client/server filter input present |
| **Products** | Add / Edit Product Modal (incl. `Add Stock`) | Yes | Read-only | Inspected 7 fields; not submitted |
| **Products** | Delete Product | Yes | No | Skipped (write-safety rule) |
| **Products** | Categories / Units / SKU / Stock History Log | No | N/A | Pack size & MRP embedded in name |
| **Customers** | Customer List & Pagination (20/page) | Yes | Yes | 89 customers across 5 pages |
| **Customers** | Search by Customer Name | Yes | Yes | Input present; `Actions` col clipped |
| **Customers** | Add / Edit Customer Modal | Yes | Read-only | Inspected fields; not submitted |
| **Customers** | Export CSV (`Customer_List.csv`) | Yes | Yes | Client-side `blob:` CSV export |
| **Customers** | Opening Balance (`/customers/opening-balance`) | Yes | Read-only | Positive=Due, Negative=Advance |
| **Customers** | Customer Detail (`/customers/:id`) & 4 Tabs | Yes | Yes | `Invoices`, `Payments`, `Returns`, `Ledger` |
| **Invoicing** | Create Invoice (`/invoice/create`) | Yes | Read-only | Multi-line items, `Advance Used`, `Paid` |
| **Invoicing** | GST / Tax / Invoice-Level Discount | No | N/A | Only line-item `Disc%` supported |
| **Invoicing** | A4 Preview (`/invoice/preview`) | Yes | Yes | Tabular A4 layout; raw ISO date |
| **Invoicing** | Thermal Preview (`/Invoice/Preview`) | Yes | Yes | Triggered from Reports `👁️`/`📥` |
| **Invoicing** | Direct PDF File Download | No | Yes | `📥` opens preview; Print uses `window.print()` |
| **Payments** | Record Payment (`Cash` / `UPI`) | Yes | Read-only | Inspected form; not submitted |
| **Payments** | Record Product Return (`Advance` mode) | Yes | Read-only | Multi-product return form |
| **Payments** | Payment / Return History Table | Yes | Yes | 64 pages; `Return` toggle shows payment rows |
| **Payments** | Row Edit (`✎`) Action | Broken | Yes | Clicking `✎` produced no visible action |
| **Expenses** | Add Expense (`Inventory Purchase` / `Operational`) | Yes | Read-only | Inspected form; not submitted |
| **Expenses** | Expense KPIs & Table | Yes | Yes | Table mislabeled `Invoice Summary` |
| **Expenses** | Edit Expense Modal | Partial | Read-only | Mislabeled `Edit Invoice`; blank Date |
| **Reports** | Sales, Paid, Return & P&L KPIs | Yes | Yes | 5 KPIs + 3 analytics charts |
| **Reports** | Export as CSV (`Invoice_Report_*.csv`) | Yes | Yes | Verified client-side CSV download |
| **Orders / Suppliers / Settings** | Dedicated Modules | No | N/A | Not present in application |
