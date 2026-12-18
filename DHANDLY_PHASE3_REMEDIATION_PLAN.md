# DHANDLY — Phase 3 Verification Remediation Plan

**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`  
**Branch:** `fix/p0-remediation-phase-1`  
**Baseline Commit:** `5b52108713da49a387319c7667704e7a4290800b`  
**Failed CI Run:** `https://github.com/afrozmiddya/DHANDLY/actions/runs/49624699692` (Job `152829177990`)  

---

## 1. Remediation Register

### `P3R-001` — PostgreSQL 16 Concurrency Test Fixture Isolation (`tests/postgres-concurrency.test.ts`)
- **Severity:** `P0`
- **Root Cause:** Tests 16 and 17 in `tests/postgres-concurrency.test.ts` reused hardcoded UUIDs (`c9999999-...`, `d9999999-...1`, `d9999999-...2`) already inserted by Test 15, causing `duplicate key value violates unique constraint` in PostgreSQL 16 CI (`Run #49624699692`).
- **Affected Files:** `tests/postgres-concurrency.test.ts`
- **Exact Correction:** Generate fresh `randomUUID()` fixture IDs for Tests 16 & 17 (and any new concurrency tests) and wrap each test in `try { ... } finally { ... }` cleanup that deletes only records created by that test.
- **Acceptance Criteria:** All 17+ PostgreSQL 16 concurrency tests pass in GitHub Actions CI without skipping or mocking.

### `P3R-002` — Mandatory Database-Level Idempotency (`supabase/migrations/0010_phase3_mandatory_idempotency.sql`)
- **Severity:** `P0`
- **Root Cause:** In `0009_phase3_financial_hardening.sql`, `set_opening_balance_tx` and `adjust_stock_tx` treated `p_idempotency_key` as optional (`IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0`), allowing null/empty/whitespace keys to bypass `idempotency_keys` claim + `payload_hash` protection at the DB boundary.
- **Affected Files & DB Functions:** `supabase/migrations/0010_phase3_mandatory_idempotency.sql` *(new)*, `src/lib/db/erp-repository.ts`, `tests/postgres-integration.test.ts`, `tests/postgres-concurrency.test.ts`
- **Exact Correction:**
  - Create `0010_phase3_mandatory_idempotency.sql` replacing `set_opening_balance_tx` and `adjust_stock_tx` so `p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0` raises an exception (`Idempotency key is required`), matching `correct_payment_tx`, `create_standalone_invoice_tx`, `create_purchase_tx`, `record_supplier_payment_tx`, and `correct_order_item_tx`.
  - Enforce `idempotencyKey` validation in `setCustomerOpeningBalance` and `adjustProductStock` in `src/lib/db/erp-repository.ts` (both local-store and Supabase modes).
  - Preserve `SECURITY DEFINER SET search_path = public` and `service_role`-only grants.
- **Regression Tests:** Missing/empty/whitespace key rejection, first-call success, duplicate replay, concurrent duplicate requests, conflicting payload rejection, and rollback on failure.

### `P3R-003` — Distributed Upstash Redis Rate Limiting (`src/lib/rate-limit.ts`)
- **Severity:** `P1`
- **Root Cause:** `src/lib/rate-limit.ts` used an in-memory `Map`, which is not shared across Vercel serverless instances.
- **Affected Files:** `src/lib/rate-limit.ts`, `src/app/api/chat/route.ts`, `src/app/api/orders/route.ts`, `src/app/api/payments/route.ts`, `src/app/api/returns/route.ts`, `src/app/api/invoices/route.ts`, `src/app/api/invoices/[id]/route.ts`, `src/app/api/purchases/route.ts`, `src/app/api/suppliers/route.ts`, `src/app/api/inventory/route.ts`, `src/app/api/settings/route.ts`, `src/app/api/products/route.ts`, `src/app/api/expenses/route.ts`, `src/app/api/customers/route.ts`, `src/app/api/customers/[id]/route.ts`
- **Exact Correction:**
  - Use Upstash Redis REST API (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) with atomic Lua/pipeline (`INCR` + `PEXPIRE` / `PTTL`) keyed by `rl:{scope}:{shopId}:{userId}` (never trusting client-supplied headers).
  - In production (`NODE_ENV === "production"`), **fail closed** (`503` or `429` service-unavailable) if Upstash Redis is missing or unreachable — never silently fall back to an unshared in-memory `Map`.
  - In non-production (`test` / `development`), require explicit opt-in (`DHANDLY_ALLOW_MEMORY_RATE_LIMIT === "true"` or `NODE_ENV === "test"`) for in-memory fallback.
  - Make `enforceApiRateLimit` `async` and `await` it in all mutating API routes.
- **Regression Tests:** Shared counter behavior across simulated instances, concurrent burst enforcement, window reset, missing Redis in production failing closed, Redis outage failing closed in production, and explicit dev/test fallback.

### `P3R-004` — Complete RBAC & Fail-Closed Role Enforcement
- **Severity:** `P0`
- **Root Cause:** `src/lib/ai/engine.ts` contained `role: params.role || "owner"` (fail-open owner fallback!), and `POST /api/orders`, `POST /api/returns`, `POST /api/invoices`, `POST /api/customers`, `PATCH /api/customers/[id]` lacked explicit `requireShopRole` checks.
- **Affected Files:** `src/lib/ai/engine.ts`, `src/lib/ai/tools.ts`, `src/app/api/orders/route.ts`, `src/app/api/returns/route.ts`, `src/app/api/invoices/route.ts`, `src/app/api/customers/route.ts`, `src/app/api/customers/[id]/route.ts`
- **Exact Correction:**
  - Remove `|| "owner"` fallback in `engine.ts` and `tools.ts`: require a valid `role` (`"owner" | "manager" | "staff"`). If missing or invalid, reject execution (`FORBIDDEN` / `Permission denied`).
  - Enforce explicit permission matrix across all API routes and AI tools:
    - `owner`: all shop operations.
    - `manager`: operational & financial mutations (orders, payments, returns, invoices, products, inventory, purchases, suppliers, expenses, customer updates, opening balance, settings).
    - `staff`: routine operational actions (read/search, customer create/update, order create/repeat, payment record, reminder draft, expense create); **denied** on `payment.correct`, `invoice.cancel`, `order.correct`, `order.add_item`, `return.create`, `product.create`/`update`, `inventory.adjust`, `customer.opening_balance`, `purchase.create`, `supplier.*`, `expense.update`, `settings.update`.
- **Regression Tests:** Owner, manager, staff, missing role, invalid role, browser/body-supplied role ignored, cross-shop denied, both Gemini & OpenAI tool loops enforce identical permissions.

---

## 2. Operational Blockers (Out of Scope for Phase 3)
- Production Supabase migrations (`0003`–`0010`) and Vercel production env vars (`P3-005`) remain deferred to Phase 4 upon explicit approval.
