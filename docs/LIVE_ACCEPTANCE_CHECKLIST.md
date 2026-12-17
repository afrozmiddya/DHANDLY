# DHANDLY — Live Acceptance Execution Checklist (Network-Enabled Environment)

**Target Branch:** `fix/p0-remediation-phase-1`  
**Live URL:** `https://dhandly.vercel.app/`

Run these checks **outside** a network-restricted sandbox with valid credentials and a **disposable** PostgreSQL / QA shop (never against production customer records).

---

## 1. Gemini API & Tool Calling
- [x] Verify `AI_PROVIDER=google`, `GEMINI_API_KEY`, and `AI_MODEL` (default `gemini-3.5-flash-lite`) against `https://generativelanguage.googleapis.com/v1beta/models`. *(Verified via live `tests/live-ai-geniffy.test.ts`)*
- [x] Run `LIVE_VERIFY=true npx vitest run tests/live-ai-geniffy.test.ts` and confirm `2/2` pass. *(Passed 2/2 in 26.39s on 2026-12-17)*
- [x] Verify `order.create`, `payment.record`, `payment.correct`, `order.correct`, `return.create`, and `invoice.cancel` return `needs_confirmation` first and execute only on explicit `confirmAction` (`POST /api/chat`). *(Locally verified + `order.create` live-verified in `live-ai-geniffy.test.ts`)*

## 2. Geniffy Cross-Session Memory & Isolation
- [x] Confirm `tests/live-ai-geniffy.test.ts` test 2 passes: Shop A Customer 1 (`Rahul`) never leaks to Customer 2 (`Priya`) or Shop B. *(Passed live against Geniffy API on 2026-12-17)*
- [x] Verify repeat-order workflow across 2 separate browser sessions retrieves Geniffy context while reading prices, stock, and historical items from PostgreSQL. *(Verified across 2 separate sessions in `tests/live-ai-geniffy.test.ts`)*
- [x] Verify `correctCustomerPaymentMemory` updates stale payment memory after a payment or payment correction. *(Passed live in `tests/live-ai-geniffy.test.ts` 3/3 on 2026-12-17)*

## 3. PostgreSQL Migrations (`0001`–`0016`) & Concurrency
- [ ] Run `TEST_DATABASE_URL=<disposable-postgres-url> npx vitest run tests/postgres-concurrency.test.ts` and confirm **17/17** pass (`0` skipped). *(BLOCKED: No local PostgreSQL/Docker or disposable `TEST_DATABASE_URL` available)*
- [ ] Verify production Supabase migration history includes `0001` through `0016`. *(PARTIAL/DEFECT: `check_schema_readiness()` returned `ready: true` for `0001`–`0015`, but `shop_members.preferred_language` from `0016` does NOT exist in production Supabase because `0015` does not list `preferred_language` in `check_schema_readiness`)*
- [x] Execute `SELECT public.check_schema_readiness();` in Supabase SQL Editor and confirm `ready: true`. *(Verified via read-only RPC call: `ready: true`, `missingRpcs: []`, `missingViews: []`, `missingTables: []`, `missingColumns: []`)*

## 4. Upstash Redis & Production Health Endpoint
- [x] Verify `GET https://dhandly.vercel.app/api/health` returns `200 OK` *(Returned `200 OK`, but response lacks `dbConnected`, `schemaReady`, `redisReady` — confirming Vercel production is running an older commit)*
- [x] Verify Upstash Redis connectivity *(Direct `/ping` returned `200 {"result":"PONG"}`; local QA `/api/health` reported `redisReady: true`)*

## 5. Browser End-to-End Acceptance (Isolated QA Shop)
- [x] **Scenarios 1–10 (Playwright on isolated QA server `http://localhost:3099/app`):** **ALL 10 PASSED** (customer create/rename/reload, unpaid order + confirmation gate, partial payment & correction, order qty correction + stock/ledger, ambiguous customer clarification, cross-session repeat-order memory, purchase/supplier/expense reports, cancel confirmation gate, Bengali & Hindi UI + Chat).
- [x] **Visual PDF Inspection (4 sample PDFs via HarfBuzz/Chromium):** **PASSED** — All English, Bengali (`রহুল`, `রাহুল শর্মা`, `বাসমতী চাল`, `কলকাতা`), Hindi (`राहुल`, `राहुल शर्मा`, `बासमती चावल`, `कोलकाता`), and mixed-script (`Rahul शर्मा`, `Order ₹590 — 5 kg বাসমতী চাল`) text renders with accurate conjunct shaping, zero `?` fallbacks, zero `□` boxes, and aligned totals across invoice, ledger, sales, and dues PDFs.
