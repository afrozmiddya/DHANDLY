# Anika Enterprise — Complete Product Audit & Reverse Engineering

**Target Application:** https://anikaenterprise.in/  
**Inspection Mode:** Strictly Read-Only Browser Audit (no records created, edited, deleted, submitted, or canceled; credentials and customer PII redacted)  
**Audit Date:** 2026-12-14  

---

## 1. Application Overview

**Anika Enterprise** (`anika`, *IceCream Distributor*) is a client-side Single Page Application (SPA) built for wholesale ice cream distribution. It manages product inventory, customer accounts (including opening balances and advances), direct invoice-based sales, payments, product returns, expenses, and financial reporting.

- **Authentication (`/login`):** Username + Password form over a full-viewport background (`assets/1.BdBn8OS2.png`). No registration, password reset, or multi-user role switcher is exposed in the UI.
- **Persistent Chrome:** 240px desktop sidebar (`<aside>`, collapsible behind `☰` on mobile) with 7 navigation links and a bottom Profile footer (`Admin` role + `My Profile` modal with `Log Out`).

---

## 2. Discovered Modules (7 Core Modules + Auth/Profile)

1. **Authentication & Profile** (`/login`, `My Profile` modal)
2. **Dashboard** (`/dashboard`)
3. **Products & Inventory** (`/products`)
4. **Customers, Opening Balance & Ledger** (`/customers`, `/customers/opening-balance`, `/customers/:id`)
5. **Invoicing & Billing** (`/invoice/create`, `/invoice/preview`, `/Invoice/Preview`)
6. **Payments & Returns** (`/payments`)
7. **Expenses** (`/expenses`)
8. **Reports & Analytics** (`/reports`)

> **Modules Not Present:** No separate **Orders/Sales** module (invoices serve directly as sales), no **Suppliers/Purchases** module (purchases are recorded as an expense category), no **Delivery/Logistics** module, no **Settings/Tax Configuration**, and no **Activity/Audit Log** or **Multi-User Permissions** page.

---

## 3. Detailed Feature Inventory

### A. Dashboard (`/dashboard`)
- **Controls:** `Month` (`January`–`December`), `Year` (`2026`–`2024`), `+ Add Invoice` button (routes to `/invoice/create`).
- **KPI Cards (4):**
  - `TOTAL SALES` (`THIS MONTH`)
  - `TOTAL CUSTOMER` (`OVERALL`)
  - `OPEN INVOICE` (`THIS MONTH`)
  - `TOTAL OUTSTANDING` (`ALL MONTHS`)
- **Charts (2):** `Monthly Sales Performance` (independent `Year` selector, Apr–Mar fiscal axis) and `Top 10 Customers` vertical bar chart.
- **Low Stock Alerts Widget (`⚠️`):** Columns `SL.`, `Product`, `Rate`, `Discount%`, `Stock Qty`.

### B. Products (`/products`)
- **Controls:** `Search Product by Name`, `+ Add Product`, pagination (20/page, 122 products across 7 pages).
- **Table Columns:** `SL`, `Product`, `Rate` (`₹`), `Discount %`, `Stock`, `Actions` (`✏️` Edit, `🗑️` Delete).
- **Add / Edit Modal Fields (7):** `Product Name` (pack count & MRP embedded in name, e.g. `ITEM NAME(30)MRP10`), `Rate`, `Discount %`, `Stock Qty`, `Add Stock`, `Low Stock Alert`, `Date`.
- **Missing:** Categories, unit selector, SKU/barcode, purchase/wholesale price tiers, stock movement history log, and CSV export.

### C. Customers (`/customers`, `/customers/opening-balance`, `/customers/:id`)
- **Controls:** `Search Customer by Name`, `+ Add Customer`, `📥 Export CSV` (client-side `blob:` download `Customer_List.csv`), `💰 Opening Balance`, pagination (20/page, 89 customers across 5 pages).
- **Table Columns:** `SL`, `Name`, `Contact`, `Total Purchase`, `Paid`, `Due` (red), `Advance` (green), `Actions` (`👁` View, `✎` Edit, `🗑` Delete).
- **Add / Edit Modal:** `Name`, `Contact(optional)`, `Address` (textarea). No GSTIN or credit limit fields.
- **Opening Balance (`/customers/opening-balance`):** `Select Customer`, amount (`positive = Due`, `negative = Advance`), `Save Opening Balance`.
- **Customer Detail (`/customers/:id`):**
  - 5 KPIs: `TOTAL PURCHASE`, `TOTAL PAID`, `OUTSTANDING DUE`, `ADVANCE`, `OPENING BALANCE`.
  - 4 Tabs:
    - `Invoices`: `Invoice No`, `Date`, `Total`, `Paid`, `Due`, `Action` (`View` → `/invoice/preview`).
    - `Payments`: `Date`, `Amount`, `Mode`, `Reference`.
    - `Returns`: `Date`, `Amount`, `Mode`, `Reference`.
    - `Ledger`: Summary (`CURRENT DUE`, `ADVANCE BALANCE`, `TOTAL ENTRIES`) + table (`Date`, `Type`, `Reference`, `Debit`, `Credit`, `Due`, `Advance`, `Description`).

---

## 4. Invoice Workflow & 5. Invoice PDF Analysis

### Creation (`/invoice/create`)
- **Customer Selection:** `Search Customer Name...` + `+ New Customer` modal, auto-populating `Previous dues`, `Customer Contact`, `Customer Address`.
- **Line Items:** `+ Add Product` adds rows with `Search Product...`, `Stock`, `Qty`, `Rate`, `Disc%`, `Total`, `Remove`.
- **Summary:** `Grand Total`, `Previous Due`, `Customer Advance`, `Advance Used`, `Paid`, `Total Balance Due`, and `Generate Invoice`.
- **Limitations:** No GST/tax calculation, no invoice-level discount, no invoice date picker, and no payment mode selector on creation.

### Preview & PDF/Download Verification
- **Two Inconsistent Preview Routes:**
  - `/invoice/preview` (from Customer Detail `View`): **A4 tabular layout** (`S.No`, `Product`, `Qty`, `Disc %`, `Rate`, `Total`).
  - `/Invoice/Preview` (from Reports `👁️` or `📥`): **Thermal receipt layout** (stacked lines).
- **Document Contents:** Distributor header, `Invoice No.- #AE...`, raw ISO timestamp (`2026-12-13T04:52:45.161Z`), customer block, totals (`Grand Total`, `Previous Due`, `Paid`, `Total Balance Due`), footer (`This is a Computer Generated Invoice`, `Authorised Signatory`), and buttons: `Back`, `Save / Print A4`, `Thermal Print`.
- **PDF Download Result:** **No direct PDF file is generated or downloaded.** Clicking `📥` in Reports navigates to `/Invoice/Preview`, and `Save / Print A4` invokes the browser's native print dialog (`window.print()`).

---

## 6. Payments & Returns (`/payments`)

- **Toggle:** `Payment` / `Return`.
- **Payment Mode:** `Customer Name`, `Customer GSTIN`, `Invoice No. (Optional)`, `Date`, `Amount (₹)`, `Payment Mode` (`Cash` / `UPI`), `Reference ID`, `+ Record Transaction`.
- **Return Mode:** Same header fields + `Returned Products` (`Product Name`, `Quantity`, `+ Add More Products`), `Payment Mode` (`Advance` only), `Reference ID`, `+ Record Transaction`.
- **History Table:** `Date`, `Customer Name`, `Invoice No.`, `Amount (₹)`, `Payment Mode`, `Reference ID`, `Actions` (`✎` Edit) — 635 rows across 64 pages.
- **Observed Defects:** Switching to `Return` updates the heading to `Recent Returns` but continues showing `cash`/`upi` payment rows; clicking row `✎` edit produces no visible modal or form action.

---

## 7. Expenses (`/expenses`) & 8. Reports (`/reports`)

- **Expenses (`/expenses`):** Filters (`Month`, `Year`, search), form (`Expenses Category`: `Inventory Purchase` / `Operational`, `Date`, `Description`, `Vendor/ Supplier`, `Payment Mode`: `Cash` / `UPI`, `Amount (₹)`), 3 KPIs (`Total Expenses`, `Inventory Purchase EXPENSES`, `Operational Expense`), and table (`Date`, `Expenses Category`, `Description`, `Vendor/ Supplier`, `Amount (₹)`, `Payment mode`, `Actions`: `✎`, `🗑`).
  - **Copy-Paste Defects:** Table is titled `Invoice Summary`; Edit modal is titled `Edit Invoice`, uses a plain text input for `Expenses Category`, leaves `Date` blank, and omits `Payment Mode`.
- **Reports (`/reports`):** Search (`Invoice NO or Name`), `Month`, `Year`, `📥 Export as CSV` (downloads `Invoice_Report_2026_12_14.csv` via `blob:`), 5 KPIs (`TOTAL SALES(With return)`, `TOTAL PAID AMOUNT`, `TOTAL RETURN AMOUNT`, `P & L`, `TOTAL SALES(without return)`), 3 charts, and `Invoice Summary` table (`Date`, `Customer Name`, `Invoice No.`, `Paid Amount (₹)`, `Due Amount (₹)`, `Reference ID`, `Actions`: `👁️`, `📥`).

---

## 9. UI/UX & Responsive Analysis

- **Desktop (`1280x800`):** Clean teal-to-slate sidebar and card layout, but `Low Stock Alerts` clips `Stock Qty`, `Top 10 Customers` chart has overlapping X-axis labels, and `/customers` clips the `Actions` (`🗑`) column.
- **Mobile (`375x812`):** Sidebar collapses cleanly behind `☰`, but wide tables (`Products` ~634px, `Customers` ~727px, `Expenses` ~594px, `Reports` ~595px) overflow horizontally, `/payments` toggle wraps onto 2 lines, and `/expenses` category select wraps awkwardly.

---

## 10. Source Code & Architecture Findings

- Source code for `https://anikaenterprise.in/` was not present in the local `DHANDLY` workspace; all findings above are directly observed from the live authenticated SPA (`assets/` bundle behavior, HTML5 History routes, client-side `blob:` CSV exports, and `window.print()`).

---

## 11. Testing Scope (Tested vs Not Tested / Blocked by Read-Only Safety)

- **Tested (Read-Only):** Login/Logout, all 7 sidebar routes, sub-routes (`/customers/opening-balance`, `/customers/:id`, `/invoice/preview`, `/Invoice/Preview`), search, pagination, CSV exports, modal field inspection, and desktop/mobile responsiveness.
- **Not Tested (Write-Protected per Safety Rules):** Submitting new customers/products/invoices/payments/returns/expenses, editing or deleting live records, and verifying backend database rollbacks.
