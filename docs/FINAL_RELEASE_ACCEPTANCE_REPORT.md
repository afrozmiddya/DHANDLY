# DHANDLY — Final Release Acceptance Report

**Date:** 2026-12-17  
**Branch:** `fix/p0-remediation-phase-1`  
**Verdict:** **`NOT READY`** *(All local, Vercel-compatible Chromium PDF, live Gemini/Geniffy, and isolated Playwright E2E checks pass; blocked only by PostgreSQL concurrency test execution without `TEST_DATABASE_URL` and pending production migrations `0016`–`0017` + Vercel deployment approval)*

---

## 1. Environment & Verification Matrix
| Check | Scope | Result | Evidence |
|---|---|---|---|
| TypeScript, ESLint, Next.js Build | Local | **PASS** | `npm run typecheck` (0), `npm run lint` (0), `npm run build` (29 routes) |
| Unit & PGlite Integration (`npm test`) | Local | **98 passed, 20 skipped** | `postgres-integration.test.ts` (11/11 incl. `0016`–`0017`), `p0-financial-safety.test.ts` (21/21), `p0-remediation-imp1-3.test.ts` (6/6), `workstream-c-and-pdf.test.ts` (3/3); skipped: `postgres-concurrency.test.ts` (17) & `live-ai-geniffy.test.ts` (3) |
| Visual PDF Inspection (Invoice, Ledger, Sales, Dues) | Local Visual (`@sparticuz/chromium` + `puppeteer-core` + base64 Noto Sans `OFL.txt`) | **PASS** | Visually verified English, Bengali (`রহুল`, `রাহুল শর্মা`, `বাসমতী চাল`, `কলকাতা`), Hindi (`राहुल`, `राहुल शर्मा`, `बासमती चावल`, `कोलकाता`), and mixed (`Rahul शर्मा`, `Order ₹590 — 5 kg বাসমতী চাল`) with zero `?` or `□` boxes |
| Live Gemini + Geniffy E2E (`tests/live-ai-geniffy.test.ts`) | QA-Live | **PASS (3/3 in 50.52s)** | Real `gemini-3.5-flash-lite` tool calling (`order.create` -> confirmation -> `order.repeat`), cross-customer/shop isolation, and `correctCustomerPaymentMemory` |
| Playwright Browser E2E (Scenarios 1–10) | QA-Live (Isolated `http://localhost:3099/app`) | **PASS (10/10)** | Customer create/rename/reload, unpaid order + confirmation gate, partial payment & correction, order qty correction + stock/ledger, ambiguous customer clarification, cross-session repeat order, purchases/suppliers/expenses, cancel gate, Bengali & Hindi UI + Chat |
| Upstash Redis Connectivity | Production-Live (Read-Only) | **PASS** | Direct `/ping` -> `200 {"result":"PONG"}`; local QA `/api/health` -> `redisReady: true` |
| Supabase Schema Readiness (`check_schema_readiness`) | Production-Live (Read-Only) | **PARTIAL / DRIFT** | `0001`–`0015` schema ready (`ready: true`), **but `0016` (`shop_members.preferred_language`) and `0017` (updated `check_schema_readiness()`) are NOT applied in production** |
| Production Vercel Health (`https://dhandly.vercel.app/api/health`) | Production-Live (Read-Only) | **STALE DEPLOYMENT** | Returned `200 OK` without `dbConnected`/`schemaReady`/`redisReady` — deployed build predates `fix/p0-remediation-phase-1` |
| PostgreSQL Multi-Connection Concurrency (`postgres-concurrency.test.ts`) | Disposable Postgres | **BLOCKED (17 skipped)** | Requires `TEST_DATABASE_URL` pointing to a real PostgreSQL instance with 3 concurrent connections; no local PostgreSQL/Docker available |

---

## 2. Vercel PDF Runtime, Migration 0016/0017 & Production Readiness Notes
- **Vercel Serverless Unicode PDF Runtime:**
  - `src/lib/pdf/chromium-pdf.ts` now uses `puppeteer-core` + `@sparticuz/chromium` on Linux/Vercel (`process.platform === "linux" || process.env.VERCEL === "1"`) and local Chrome/Edge/Playwright Chromium on Windows, embedding `public/fonts/NotoSans*.ttf` as base64 `data:font/ttf;base64,...` `@font-face` rules.
  - `next.config.ts` declares `serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"]` and `outputFileTracingIncludes` for all 3 PDF routes (`/api/invoices/[id]/pdf`, `/api/customers/[id]/pdf`, `/api/reports/pdf`), each configured with `runtime = "nodejs"` and `maxDuration = 30`. Next.js build output tracing (`.nft.json`) verified **505** traced files per PDF route including **6** NotoSans font entries and **20** `@sparticuz/chromium` entries.
  - If Chromium is unavailable, `renderHtmlToPdfBytes` throws `DhandlyError(..., "SERVICE_UNAVAILABLE")` (HTTP 503) rather than silently producing broken Indic glyphs (verified by unit test in `tests/workstream-c-and-pdf.test.ts`). Note: Linux/Vercel runtime execution itself remains unverified until deployed to Vercel.
- **Migration `0016` & `0017`:**
  - `0016_user_language_preference.sql` is safe, additive, and idempotent (`ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'en' CHECK (...)`).
  - `0017_schema_readiness_language_check.sql` updates `public.check_schema_readiness()` so it detects missing `shop_members.preferred_language` (verified in PGlite `tests/postgres-integration.test.ts` test 11).
- **Approval Required Before Production Launch:**
  1. Run `TEST_DATABASE_URL=<disposable-pg> npx vitest run tests/postgres-concurrency.test.ts` (17/17 pass).
  2. Apply `supabase/migrations/0016_user_language_preference.sql` and `0017_schema_readiness_language_check.sql` to production Supabase.
  3. Push `fix/p0-remediation-phase-1` / merge PR and deploy to Vercel.
  4. Verify `GET https://dhandly.vercel.app/api/health` returns `dbConnected: true`, `schemaReady: true`, `redisReady: true` and test `/api/invoices/[id]/pdf` on Vercel.
