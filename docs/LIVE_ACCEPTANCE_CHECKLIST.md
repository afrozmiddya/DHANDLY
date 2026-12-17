# DHANDLY — Live Acceptance Execution Checklist (Network-Enabled Environment)

**Target Branch:** `fix/p0-remediation-phase-1`  
**Live URL:** `https://dhandly.vercel.app/`

Run these checks **outside** a network-restricted sandbox with valid credentials and a **disposable** PostgreSQL / QA shop (never against production customer records).

---

## 1. Gemini API & Tool Calling
- [ ] Verify `AI_PROVIDER=google`, `GEMINI_API_KEY`, and `AI_MODEL` (default `gemini-3.5-flash-lite`) against `https://generativelanguage.googleapis.com/v1beta/models`.
- [ ] Run `LIVE_VERIFY=true npx vitest run tests/live-ai-geniffy.test.ts` and confirm `2/2` pass.
- [ ] Verify `order.create`, `payment.record`, `payment.correct`, `order.correct`, `return.create`, and `invoice.cancel` return `needs_confirmation` first and execute only on explicit `confirmAction` (`POST /api/chat`).

## 2. Geniffy Cross-Session Memory & Isolation
- [ ] Confirm `tests/live-ai-geniffy.test.ts` test 2 passes: Shop A Customer 1 (`Rahul`) never leaks to Customer 2 (`Priya`) or Shop B.
- [ ] Verify repeat-order workflow across 2 separate browser sessions retrieves Geniffy context while reading prices, stock, and historical items from PostgreSQL.
- [ ] Verify `correctCustomerPaymentMemory` updates stale payment memory after a payment or payment correction.

## 3. PostgreSQL Migrations (`0001`–`0016`) & Concurrency
- [ ] Run `TEST_DATABASE_URL=<disposable-postgres-url> npx vitest run tests/postgres-concurrency.test.ts` and confirm **17/17** pass (`0` skipped).
- [ ] Verify production Supabase migration history includes `0001` through `0016`.
- [ ] Execute `SELECT public.check_schema_readiness();` in Supabase SQL Editor and confirm `ready: true`.

## 4. Upstash Redis & Production Health Endpoint
- [ ] Verify `GET https://dhandly.vercel.app/api/health` returns `200 OK` with:
  - `dbConnected: true`
  - `schemaReady: true`
  - `redisReady: true`
  - `integrations.aiConfigured: true`
  - `integrations.geniffyConfigured: true`
- [ ] Confirm rapid requests to `/api/chat` or `/api/payments` trigger `429` from Upstash Redis.

## 5. Browser End-to-End Acceptance (Isolated QA Shop)
- [ ] **Scenario 1:** Create customer, edit name/phone/address, reload/new session, retrieve details.
- [ ] **Scenario 2:** Create multi-product order via chat confirmation gate; verify invoice, stock deduction, and balance.
- [ ] **Scenario 3:** Record partial payments and verify customer ledger.
- [ ] **Scenario 4:** Correct order quantity / payment amount via confirmation gate; verify no duplicate orders/payments and accurate stock/ledger.
- [ ] **Scenario 5:** Retrieve previous preferences/orders in a new conversation; verify customer isolation.
- [ ] **Scenario 6:** Add stock, record sale, adjust stock, verify `stock_movements`.
- [ ] **Scenario 7:** Record purchase, process purchase return, pay supplier, verify supplier dues.
- [ ] **Scenario 8:** Record expenses and verify dashboard & date-range reports (`/api/dashboard?from=...&to=...`).
- [ ] **Scenario 9:** Prepare sensitive action and click **Cancel**; verify zero DB mutations and replay rejection (`409`).
- [ ] **Scenario 10:** Test English, Bengali (`bn`), Hindi (`hi`), mixed-language chat, and download/visually inspect Bengali & Hindi invoice/ledger/report PDFs.
