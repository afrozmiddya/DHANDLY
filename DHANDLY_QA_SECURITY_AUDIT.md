# DHANDLY — Complete QA, Functional Testing & Security Audit Report

**Target Application:** https://dhandly.vercel.app/  
**Repository:** https://github.com/afrozmiddya/DHANDLY  
**Audited Baseline Commit:** `bed9f52fb80a8834a2e8cd219b0783e5da65424f` (`main`)  
**Audit Date:** 2026-12-14  

---

## 1. Executive Summary

DHANDLY's core architecture—Next.js 15 App Router, Supabase Auth + Row Level Security, deterministic PostgreSQL ledger (`create_order_tx` RPC + `customer_balances_v` view), Zod-validated AI tool execution, and Geniffy customer-scoped memory—is functionally sound and verified locally against live Supabase (`redykwktwjmqduumqyjb.supabase.co`), live Gemini (`gemini-3.5-flash-lite`), and live Geniffy (`pro` plan).

However, the **live Vercel deployment (`https://dhandly.vercel.app/`)** currently lacks Supabase environment variables (`supabaseConfigured: false`, `supabaseAdminConfigured: false` in `/api/health`), which blocks all authentication, `/app`, and `/admin` workflows on the public URL. Additionally, our audit uncovered and fixed **1 P1 issue** (LLM `order_repeat` confirmation bypass) and **4 P2 issues** (missing HTTP security headers, malformed JSON returning `500` instead of `400`, tablet `768px` header wrapping + missing `aria-expanded` on FAQ, and payment double-submit guard).

**Final Verdict: `NOT READY`** (for public production release on `https://dhandly.vercel.app/` until the P0 Vercel Supabase environment variable gap is configured and temporary demo credentials are rotated).

---

## 2. Application Architecture Reviewed

- **Frontend Routes:** `/` (`LandingPage`), `/login` (Supabase Auth), `/app` (`DhandlyWorkspace` + `ChatAssistant` + 10 structured modules), `/admin` (`AdminConsole`).
- **Backend APIs:** `/api/health`, `/api/dashboard`, `/api/chat`, `/api/customers`, `/api/products`, `/api/orders`, `/api/invoices`, `/api/payments`, `/api/inventory`, `/api/expenses`, `/api/reminders`, `/api/settings`, `/api/auth/logout`, `/api/admin/overview`, `/api/admin/shops`, `/api/admin/users`.
- **Database & Security:** PostgreSQL schema (`0001_dhandly_schema.sql`, `0002_admin_and_roles.sql`), RLS (`public.is_shop_member(shop_id)`), `create_order_tx` atomic RPC, `customer_balances_v` view, `idempotency_keys`, `activity_logs`.
- **External Integrations:** Supabase Auth & PostgreSQL, Geniffy SDK (`geniffy@0.8.0`), Google Gemini (`gemini-3.5-flash-lite` with `thoughtSignature` preservation).

---

## 3. Complete Page & Feature Test Matrix

| Route / Feature | Environment Tested | Status | Notes |
|---|---|---|---|
| `/` Public Landing Page | Live Vercel + Local Prod | **Tested & Passed** | All 10 sections render; FAQ toggles; `/login` CTAs work; 0 console/network errors |
| `/login` Auth UI & Validation | Live Vercel | **Tested & Failed (Env)** | HTML5 validation works; sign-in blocked on Vercel due to missing Supabase env vars |
| `/login` Auth UI & Redirects | Local Prod + Live Supabase | **Tested & Passed** | Admin → `/admin`, Shop Owner → `/app`, Sign Out → `/login` |
| `/app` Shop Owner Workspace | Local Prod + Live Supabase | **Tested & Passed** | All 12 nav sections load; Priya Sen ₹450 due, orders, invoices, stock verified |
| `/admin` Admin Console | Local Prod + Live Supabase | **Tested & Passed** | Platform stats, shop status, user list, system health, audit logs verified |
| `/app` & `/admin` on Vercel | Live Vercel | **Blocked** | Blocked by missing `NEXT_PUBLIC_SUPABASE_*` & `SUPABASE_SERVICE_ROLE_KEY` on Vercel |

---

## 4. API Endpoint Test Matrix

| Endpoint | Method | Auth Enforced | Input Validation | Live Vercel Status | Local Prod Status |
|---|---|---|---|---|---|
| `/api/health` | GET | Public | N/A | HTTP 200 (`supabaseConfigured: false`) | HTTP 200 |
| `/api/dashboard` | GET | `requireShopContext()` | N/A | HTTP 401 (unauth) | HTTP 200 (auth) / 401 (unauth) |
| `/api/chat` | POST | `requireShopContext()` | Zod (`ChatPostSchema`) | HTTP 401 (unauth) | HTTP 200 (auth) |
| `/api/customers` | GET/POST | `requireShopContext()` | Zod | HTTP 401 (unauth) | HTTP 200 / 201 |
| `/api/products` | GET/POST/PATCH | `requireShopContext()` | Zod | Not tested individually | HTTP 200 / 201 |
| `/api/orders` | GET/POST | `requireShopContext()` | Zod + `idempotencyKey` | Not tested individually | HTTP 200 / 201 |
| `/api/invoices` | GET | `requireShopContext()` | N/A | Not tested individually | HTTP 200 |
| `/api/payments` | GET/POST | `requireShopContext()` | Zod + `idempotencyKey` | Not tested individually | HTTP 200 / 201 |
| `/api/inventory` | GET | `requireShopContext()` | N/A | Not tested individually | HTTP 200 |
| `/api/expenses` | GET/POST | `requireShopContext()` | Zod | Not tested individually | HTTP 200 / 201 |
| `/api/reminders` | GET/POST | `requireShopContext()` | Zod | Not tested individually | HTTP 200 / 201 |
| `/api/settings` | GET/PATCH | `requireShopContext()` | Zod | Not tested individually | HTTP 200 |
| `/api/auth/logout` | POST | Session | N/A | Not tested individually | HTTP 200 |
| `/api/admin/overview` | GET | `requireAdminContext()` | N/A | HTTP 401 (unauth) | HTTP 200 (admin) / 403 (owner) |
| `/api/admin/shops` | GET/PATCH | `requireAdminContext()` | Zod | Not tested individually | HTTP 200 (admin) / 403 (owner) |
| `/api/admin/users` | GET | `requireAdminContext()` | N/A | Not tested individually | HTTP 200 (admin) / 403 (owner) |

---

## 5. Database & Financial Integrity Results

- **Atomic Order + Invoice + Stock + Payment (`create_order_tx`)**: **Tested & Passed** — verified stock deduction via `stock_movements` and rollback on insufficient stock.
- **Multi-Payment Balance Math**: **Tested & Passed** — verified ₹1,000 order − ₹300 initial payment − ₹200 second payment = **₹500 outstanding** (`tests/dhandly.test.ts`), plus Priya Sen's ₹540 − ₹90 = **₹450 outstanding** in live Supabase.
- **Idempotency**: **Tested & Passed** — duplicate `idempotencyKey` returns cached result without double-deducting stock.

---

## 6. Geniffy Memory Test Results

- **Live Geniffy Connectivity**: **Tested & Passed** (`pro (ok)`).
- **Cross-Session Repeat Order Recall**: **Tested & Passed** (`tests/live-ai-geniffy.test.ts` + live browser `/app`).
- **Customer & Shop Memory Isolation**: **Tested & Passed** — `cust-rahul` in `shop-a` recalled `Basmati Rice` without seeing `cust-priya`'s `Sugar`, and `shop-b` received no memories from `shop-a`.
- **Memory Correction (`memories.correct`)**: **Tested & Passed** in unit tests (`tests/dhandly.test.ts`); live `correct()` relies on `memories.list()` matching current memories.

---

## 7. Authentication & Authorization Results

- Unauthenticated `/app` and `/admin` redirect to `/login`; APIs return `401 Unauthorized`.
- Admin role is verified server-side via immutable `user.app_metadata.role === "admin"` and `platform_admins` table.
- Shop owner accessing `/admin` or `/api/admin/*` is blocked with `403 Forbidden`.

---

## 8. OWASP Security Audit Results

- **Broken Access Control (A01)**: **Pass** — server-side `requireShopContext()` and `requireAdminContext()` enforced on all routes; RLS enabled on all 19+ tables.
- **Cryptographic / Secrets Exposure (A02)**: **Pass** — `.env` excluded from Git; `SUPABASE_SERVICE_ROLE_KEY`, `GENIFFY_API_KEY`, and `GEMINI_API_KEY` are server-only.
- **Injection / AI Tool Safety (A03)**: **Fixed (P1)** — no raw SQL from LLM; all tools Zod-validated; `order_repeat` confirmation gate now enforced server-side (`confirmExecute: false` for LLM calls).
- **Security Misconfiguration (A05)**: **Fixed (P2)** on codebase (`next.config.ts` security headers added), **Blocked (P0)** on live Vercel until Supabase env vars are added.
- **Vulnerable Components (A06)**: **Documented (P3)** — `npm audit --omit=dev` flagged transitive high-severity advisories in `ai <=5.0.206` / `@ai-sdk/provider-utils <=3.0.27` and `jsondiffpatch <=0.7.5` (fix requires breaking upgrade to `ai@7.1.5`).

---

## 9. Performance Results (Actual Measurements)

Measured from `https://dhandly.vercel.app/` HTTP probes:
- `GET /`: `628ms` (HTTP 200)
- `GET /login`: `75ms` (HTTP 200)
- `GET /app`: `520ms` (HTTP 200)
- `GET /admin`: `520ms` (HTTP 200)
- `GET /api/health`: `1024ms` (HTTP 200)
- `GET /api/dashboard` (unauth): `343ms` (HTTP 401)
- `GET /api/admin/overview` (unauth): `570ms` (HTTP 401)
- `GET /api/customers` (unauth): `289ms` (HTTP 401)

*Note: Client-side `window.performance.timing` and Lighthouse scores were not collected because `page.evaluate` is disabled in the browser sandbox.*

---

## 10. Browser & Responsive Testing Results

- **Desktop (`1280x800`)**: **Pass** — clean layout, 0 horizontal overflow (`1264.8px`), 0 console errors.
- **Tablet (`768x1024`)**: **Fail → Fixed (P2)** — header nav wrapped onto 2 lines at `768px`; fixed by moving desktop nav breakpoint from `md:` to `lg:` (`1024px`).
- **Mobile (`375x812`)**: **Pass** — clean hamburger drawer, 0 horizontal overflow (`360px`).

---

## 11. Discovered Issues Register

| ID | Severity | Affected Page / API | Description & Evidence | Recommended Fix | Status |
|---|---|---|---|---|---|
| **QA-001** | **P0** | `https://dhandly.vercel.app` (`/api/health`, `/login`, `/app`, `/admin`) | Live Vercel deployment has `supabaseConfigured: false`, blocking all logins and dashboards. | Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` in Vercel Project Settings and redeploy. | **Open (External)** |
| **QA-002** | **P1** | `src/lib/ai/engine.ts`, `ChatAssistant.tsx` | LLM could pass `confirmExecute: true` to `order_repeat`, bypassing confirmation and creating duplicate orders when user clicked Confirm. | Force `confirmExecute: false` on LLM `order_repeat` calls; clear `pendingConfirmation` in UI after confirm. | **Fixed & Verified** |
| **QA-003** | **P2** | `https://dhandly.vercel.app/` (`next.config.ts`) | Missing `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` headers. | Added `headers()` in `next.config.ts`. | **Fixed (Pending Vercel Redeploy)** |
| **QA-004** | **P2** | `src/lib/api-response.ts` | Malformed JSON body (`SyntaxError`) returned HTTP 500 instead of HTTP 400. | Added `SyntaxError` → HTTP 400 handling in `handleApiError`. | **Fixed & Verified** |
| **QA-005** | **P2** | `src/components/LandingPage.tsx` | Header wrapped onto 2 lines at `768px` tablet width; FAQ buttons lacked `aria-expanded`. | Switched header breakpoint to `lg:` and added `aria-expanded={isOpen}`. | **Fixed & Verified** |
| **QA-006** | **P2** | `src/components/StructuredModules.tsx` | `PaymentsModule` lacked a `submitting` disabled state on `Record Payment`. | Added `submitting` state guard. | **Fixed & Verified** |
| **QA-007** | **P2** | Demo Accounts (`afrozmiddya573@gmail.com`, `techtsarafroz@gmail.com`) | Temporary demo passwords match email addresses. | Rotate both passwords before public launch. | **Open (Operational)** |
| **QA-008** | **P3** | `package.json` (`ai@4.3.x`) | `npm audit --omit=dev` reports transitive high advisories in `@ai-sdk/provider-utils` / `jsondiffpatch` (requires breaking `ai@7.1.5` upgrade). | Plan controlled upgrade to AI SDK v5/v7 post-Buildathon. | **Open (Tracked)** |

---

## 12. Changes Made & Regression Test Results

- Modified [engine.ts](file:///C:/Users/afroz%20middya/OneDrive/Desktop/DHANDLY/src/lib/ai/engine.ts), [api-response.ts](file:///C:/Users/afroz%20middya/OneDrive/Desktop/DHANDLY/src/lib/api-response.ts), [next.config.ts](file:///C:/Users/afroz%20middya/OneDrive/Desktop/DHANDLY/next.config.ts), [ChatAssistant.tsx](file:///C:/Users/afroz%20middya/OneDrive/Desktop/DHANDLY/src/components/ChatAssistant.tsx), [LandingPage.tsx](file:///C:/Users/afroz%20middya/OneDrive/Desktop/DHANDLY/src/components/LandingPage.tsx), [StructuredModules.tsx](file:///C:/Users/afroz%20middya/OneDrive/Desktop/DHANDLY/src/components/StructuredModules.tsx), and [dhandly.test.ts](file:///C:/Users/afroz%20middya/OneDrive/Desktop/DHANDLY/tests/dhandly.test.ts).
- Regression pipeline (`typecheck`, `vitest run` 12/12 unit tests, `LIVE_VERIFY=true` 2/2 live Gemini+Geniffy tests, `next lint`, and `next build`) executed after all fixes.

---

## 13. Remaining Risks & Final Production-Readiness Verdict

- **Verdict:** **`NOT READY`** for public production traffic on `https://dhandly.vercel.app/` until:
  1. **QA-001**: Supabase environment variables are added to Vercel and redeployed.
  2. **QA-007**: Temporary demo account passwords are rotated.
