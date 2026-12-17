# DHANDLY — Final Release Acceptance Report

**Date:** 2026-12-17  
**Branch:** `fix/p0-remediation-phase-1`  
**Verdict:** **`NOT READY`** *(All local, PDF, live Gemini/Geniffy, and isolated Playwright E2E checks pass; blocked only by PostgreSQL concurrency test execution without `TEST_DATABASE_URL` and pending production migration `0016` + Vercel deployment approval)*

---

## 1. Environment & Verification Matrix
| Check | Scope | Result | Evidence |
|---|---|---|---|
| TypeScript, ESLint, Next.js Build | Local | **PASS** | `npm run typecheck` (0), `npm run lint` (0), `npm run build` (29 routes) |
| Unit & PGlite Integration (`npm test`) | Local | **97 passed, 19 skipped** | `postgres-integration.test.ts` (10/10), `p0-financial-safety.test.ts` (21/21), `p0-remediation-imp1-3.test.ts` (6/6), `workstream-c-and-pdf.test.ts` (3/3) |
| Visual PDF Inspection (Invoice, Ledger, Sales, Dues) | Local Visual (HarfBuzz/Chromium + Noto Sans `OFL.txt`) | **PASS** | Replaced `@pdf-lib/fontkit` Indic shaping with Chromium HTML-to-PDF (`src/lib/pdf/chromium-pdf.ts`). Visually verified English, Bengali (`রহুল`, `রাহুল শর্মা`, `বাসমতী চাল`, `কলকাতা`), Hindi (`राहुल`, `राहुल शर्मा`, `बासमती चावल`, `कोलकाता`), and mixed (`Rahul शर्मा`, `Order ₹590 — 5 kg বাসমতী চাল`) with zero `?` or `□` boxes |
| Live Gemini + Geniffy E2E (`tests/live-ai-geniffy.test.ts`) | QA-Live | **PASS (3/3 in 50.52s)** | Real `gemini-3.5-flash-lite` tool calling (`order.create` -> confirmation -> `order.repeat`), cross-customer/shop isolation, and `correctCustomerPaymentMemory` |
| Playwright Browser E2E (Scenarios 1–10) | QA-Live (Isolated `http://localhost:3099/app`) | **PASS (10/10)** | Customer create/rename/reload, unpaid order + confirmation gate, partial payment & correction, order qty correction + stock/ledger, ambiguous customer clarification, cross-session repeat order, purchases/suppliers/expenses, cancel gate, Bengali & Hindi UI + Chat |
| Upstash Redis Connectivity | Production-Live (Read-Only) | **PASS** | Direct `/ping` -> `200 {"result":"PONG"}`; local QA `/api/health` -> `redisReady: true` |
| Supabase Schema Readiness (`check_schema_readiness`) | Production-Live (Read-Only) | **PARTIAL / DRIFT** | `0001`–`0015` schema ready (`ready: true`), **but `0016` (`shop_members.preferred_language`) is NOT applied in production** |
| Production Vercel Health (`https://dhandly.vercel.app/api/health`) | Production-Live (Read-Only) | **STALE DEPLOYMENT** | Returned `200 OK` without `dbConnected`/`schemaReady`/`redisReady` — deployed build predates `fix/p0-remediation-phase-1` |
| PostgreSQL Multi-Connection Concurrency (`postgres-concurrency.test.ts`) | Disposable Postgres | **BLOCKED (17 skipped)** | No local PostgreSQL/Docker or disposable `TEST_DATABASE_URL` available |

---

## 2. Migration 0016 & Production Readiness Notes
- **Migration `0016_user_language_preference.sql`:** Safe, additive, idempotent (`ALTER TABLE public.shop_members ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'bn', 'hi'))`).
- **Why `check_schema_readiness()` missed it:** `0015_enforce_no_rpc_overloads.sql` checks only `0001`–`0015` tables/columns (`shops.status`, `shops.is_active`, `idempotency_keys.operation`, `idempotency_keys.payload_hash`, `chat_request_locks.lease_token`, `chat_request_locks.fence_version`) and was not updated when `0016` was added.
- **Approval Required Before Production Launch:**
  1. Run `TEST_DATABASE_URL=<disposable-pg> npx vitest run tests/postgres-concurrency.test.ts` (17/17 pass).
  2. Apply `supabase/migrations/0016_user_language_preference.sql` to production Supabase.
  3. Push `fix/p0-remediation-phase-1` / merge PR and deploy to Vercel (ensure Chromium or `CHROMIUM_PATH` is configured if Indic PDFs are generated server-side in production).
  4. Verify `GET https://dhandly.vercel.app/api/health` returns `dbConnected: true`, `schemaReady: true`, `redisReady: true`.
