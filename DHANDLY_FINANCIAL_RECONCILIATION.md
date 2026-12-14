# DHANDLY — Financial Reconciliation Report

**Shop:** `QA Stress Test Mart` (`9dd49981-a184-4272-ad9f-3d42e1be7579`)  
**Source of Truth Verified:** Supabase PostgreSQL (`orders`, `invoices`, `payments`, `products`, `customer_balances_v`)

---

## 1. Customer-by-Customer Financial Reconciliation

| Customer | Expected Real-World Balance (If AI Had Worked) | Actual PostgreSQL `total_billed` | Actual PostgreSQL `total_paid` | Actual PostgreSQL `outstanding_balance` | Variance & Root Cause |
|---|---:|---:|---:|---:|---|
| **Rahul Das** (`69c9acec...`) | **₹80** (1L oil ₹180 + 5kg rice ₹600 - ₹200 paid = ₹580; or if 2->3 cartons biscuits on Sen/Das: +₹900 - ₹1000 = ₹480) | **₹5,700** | **₹1,200** | **₹4,500** | **+₹3,920–₹4,020 overbilled.** Test 2.2 created duplicate 10L oil + 5kg rice order (₹2,400); Test 3.1 failed to reduce 10L oil to 1L (-₹1,620); Test 4.1 & 4.2 created 2 + 3 = 5 cartons biscuits on `Rahul Das` (₹1,500). |
| **Rahul Sen** (`1b7f5a0f...`) | Should have received biscuits/payment if disambiguated | **₹0** | **₹0** | **₹0** | Ambiguous `"Rahul"` requests silently routed to `Rahul Das`. |
| **Priya Das** (`721ae864...`) | ₹0 | **₹0** | **₹0** | **₹0** | Reconciles. |
| **Edge Finance Buyer** (`cc3bb232...`) | **₹0** (or ₹280–₹400 advance if return/overpayment credited) | **₹1,640** | **₹1,640** | **₹0** | **Corrupted ledger.** Includes duplicate `ORD-20261214-f7ed7a` (₹600) + `ORD-20261214-46e674` (₹600) + `ORD-20261214-a16ee6` (₹80) + duplicate `"edit"` order `ORD-20261214-35e521` (₹360), plus **unauthorized ₹440 payment** (`b19ee3dd...`) from Test 8 Turn 5. Return of 1 kg rice (₹120) was never credited. |
| **Memory Priya** (`688d345a...`) | **₹360** (3kg rice ₹360 + 1 soap ₹40 - ₹40 paid) | **₹400** | **₹40** | **₹360** | **Reconciles cleanly.** |
| **Concurrent Buyer 2** (`c23214e0...`) | **₹450** (₹600 - ₹100 idempotent - ₹50) or **₹400** | **₹600** | **₹300** | **₹300** | **-₹100 to -₹150 under-due (double-credited payment).** Concurrent `POST /api/payments` with identical `idempotencyKey` inserted TWO ₹100 rows (`18d21a5c...` & `be740dfe...`), plus two ₹50 rows (`d328a57c...` & `130c1c47...`). |

---

## 2. Inventory Reconciliation (`products`)

| Product | Starting Stock | Net Legitimate Sales/Adds | Actual DB `stock_qty` | Discrepancy & Root Cause |
|---|---:|---:|---:|---|
| **Mustard Oil** (`₹180/litre`) | 100 | -1L (Rahul real order) = 99 | **89** | **-10L** due to duplicate 10L order in Test 2.2 (20L deducted total, +9L restored in Test 3.1). |
| **Basmati Rice** (`₹120/kg`) | 100 | -5kg (Rahul) - 3kg (Edge) - 3kg (Mem Priya) - 5kg (Conc2) + 1kg return = 85 | **75** | **-10kg** due to extra 5kg setup order + 5kg/3kg duplicate order on Edge Finance Buyer. |
| **Biscuits** (`₹300/carton`) | 50 | -3 cartons (if edited 2->3) = 47 | **45** | **-2 cartons** because Test 4.2 created a new 3-carton order instead of editing the 2-carton order. |
| **Soap** (`₹40/unit`) | 50 | +20 (Test 5.2) - 2 (Edge) - 1 (Mem Priya) = 67 | **67** | **Reconciles cleanly.** |

---

## 3. Invoice & Ledger Table Parity Check

- `invoices` vs `orders` (within `0001_dhandly_schema.sql`): Every `order_create` call created a matching `invoice` row with identical `total_amount` and `paid_amount`.
- `customer_ledger_entries`: **Table does not exist in production Supabase** (`0003_wholesale_erp_upgrade.sql` not applied).
- `inventory_movements`: **Table does not exist in production Supabase** (`PGRST205`).
- `returns`: **Table does not exist in production Supabase**.
- `invoices.additional_charges`: **Column does not exist in production Supabase**, causing `POST /api/invoices` to fail with HTTP `500`.
