# DHANDLY — Post-Upgrade Database & Production Readiness Audit

**Audited Baseline:** `ecb452f3b1f3b1d935830ebbacbf276444e56fb6` (`main`) + Post-Upgrade Audit Fixes  
**Audit Date:** 2026-12-14  

---

## 1. Critical Issues Found & Fixed During Post-Upgrade Audit

1. **Migration `0003` Re-run Failure (`CREATE POLICY` without `DROP POLICY IF EXISTS`)** — **FIXED:** Replaced bare `CREATE POLICY` statements with `DROP POLICY IF EXISTS ...; CREATE POLICY ...` and wrapped constraint updates in `DO $$` blocks.
2. **Ledger History Destruction (`ON DELETE CASCADE` on `customer_ledger_entries` & `supplier_ledger_entries`)** — **FIXED:** Changed to `ON DELETE RESTRICT` so deleting a customer or supplier cannot silently wipe financial history.
3. **Cross-Shop Foreign Key Manipulation** — **FIXED:** Added composite `UNIQUE (shop_id, id)` indexes on parent tables and composite FKs `(shop_id, <parent_id>)` on `customer_ledger_entries`, `returns`, `return_items`, `purchases`, `purchase_items`, `supplier_payments`, and `supplier_ledger_entries`.
4. **Stale `customer_balances_v` View** — **FIXED:** Replaced with `CREATE OR REPLACE VIEW public.customer_balances_v` reconciling `opening_due + total_billed - opening_advance - total_paid - total_returns` while preserving `0001` column names.
5. **PDF Truncation on Long Product Lists (`src/lib/pdf/invoice-pdf.ts`)** — **FIXED:** Added automatic multi-page pagination (`pdf.addPage`) when `y < 140` (and summary page-break when `y < 210`).
6. **Non-Atomic Invoice Cancellation & Missing `.eq("shop_id", shopId)` Filters (`src/lib/db/erp-repository.ts`)** — **FIXED:** Added `cancel_invoice_tx` PostgreSQL RPC in `0003` with `FOR UPDATE` locking and added explicit `.eq("shop_id", shopId)` on all Supabase `products`/`invoices`/`invoice_items` queries.

---

## 2. Verification Matrix (Honest Distinction)

- **Unit Tested (Vitest — Local Store & `pdf-lib`):**
  - `tests/dhandly.test.ts` (12 tests): Core orders, repeat orders, idempotency, ₹450/₹500 math, Geniffy isolation, auth RBAC.
  - `tests/erp-upgrade.test.ts` (10 tests): Cases 1–11 (Opening advance, partial payments, returns & qty caps, inventory, idempotency, tenant isolation, 35-item multi-page PDF, cancellation, stock adjustment, supplier purchase, cross-shop IDOR, insufficient-stock rollback).
- **Live Integration Tested (Gemini + Geniffy):**
  - `tests/live-ai-geniffy.test.ts` (2 tests): Live `gemini-3.5-flash-lite` tool calling + live `https://api.geniffy.com` cross-session recall & 2-shop/2-customer isolation.
- **Database Integration Tested (Live Supabase):**
  - `0001` & `0002` verified against live `redykwktwjmqduumqyjb.supabase.co`.
  - **`0003_wholesale_erp_upgrade.sql` has NOT been executed against live Supabase** (per audit rule), so live PostgreSQL execution of `0003` tables, composite FKs, `customer_balances_v`, and `cancel_invoice_tx` is **Not Yet Verified on Live Supabase**.

---

## 3. Production Deployment Readiness Verdict: **`NOT READY`**

**Exact Blockers:**
1. **`0003_wholesale_erp_upgrade.sql` not yet applied to live Supabase (`redykwktwjmqduumqyjb`)** — New ERP write operations (`returns`, `suppliers`, `purchases`, `customer_ledger_entries`, `opening_balance`) will fail on live Supabase until `0003` is executed in the Supabase SQL Editor.
2. **Demo account passwords** (`afrozmiddya573@gmail.com`, `techtsarafroz@gmail.com`) must be rotated before public production access.
