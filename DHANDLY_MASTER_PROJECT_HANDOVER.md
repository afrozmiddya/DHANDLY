# DHANDLY — Master Project Handover (Parts 1–10)

**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`  
**Active Branch:** `fix/p0-remediation-phase-1` (`909848f248468be038d9c7ac01495994742b7964`, PR #1 -> `main` open & unmerged)  
**Hackathon:** Buildathon 2026 by Studio1 (`https://www.buildathon.studio1hq.com/problem-statements`) — **PS-02: Digital Khata for Neighbourhood Retail**  
**Live URL:** `https://dhandly.vercel.app/` (currently running pre-PR #1 `main`)  
**Handover Date:** 2026-12-16

---

## PART 1 — Complete Project History

1. **Why DHANDLY Was Created & Problem Solved:** Built for Buildathon 2026 **PS-02 (Digital Khata for Neighbourhood Retail)** to replace manual paper khatas and complex ERP forms for neighbourhood retailers/wholesalers with a chat-first AI Business Operating System backed by an authoritative PostgreSQL ledger and Geniffy persistent customer memory.
2. **Architecture Evolution:**
   - **Initial MVP (`95074bb`–`361a3f9`):** Next.js 15 App Router, Supabase Auth + PostgreSQL (`0001`, `0002`), Admin Console, Landing Page, Wholesale ERP upgrade (`0003`: suppliers, purchases, returns, composite FKs, `customer_balances_v`), WhatsApp inbound inbox (`8707c2c`) subsequently reverted (`54559cf`).
   - **Phase 1 (`9f1201b`–`b0b360b`):** Eliminated non-atomic financial writes; added `0004`–`0006` (`SECURITY DEFINER` RPCs, `idempotency_keys.payload_hash`, `chat_request_locks` lease fencing, `create_expense_tx`), current-message AI authorization (`src/lib/ai/authorization.ts`), and `[customer:<id>]` Geniffy memory scoping (`src/lib/geniffy/memory.ts`).
   - **Phase 2 (`3af1f5d`–`efa5306`):** Added `customer_update`, `cancel_invoice_tx` (`0007`), `add_order_item_tx` (`0008`), multi-turn pronoun resolution, 30-message history window, and Gemini `429`/`503` retries.
   - **Phase 3 (`bfb3688`–`cb3bb15`):** Closed remaining non-atomic ERP paths (`0009`–`0010`: `correct_payment_tx`, `create_standalone_invoice_tx`, `create_purchase_tx`, `record_supplier_payment_tx`, `set_opening_balance_tx`, `adjust_stock_tx`), enforced `owner`/`manager`/`staff` RBAC, and added fail-closed Upstash Redis rate limiting (`src/lib/rate-limit.ts`).
   - **Phase 4 (`6ba6d72`–`909848f` + Live DB Sync):** Pinned `geniffy@0.8.0`, implemented `check_schema_readiness()` (`0011`–`0015`) in `/api/health`, applied `0013`–`0015` to live Supabase (`redykwktwjmqduumqyjb`), dropped leftover 5-arg `correct_order_item_tx` overload, and deduplicated empty `"Edge Finance Buyer"` customer rows so `uq_customers_shop_lower_name` is active.
3. **What Remains Unresolved:** Vercel Production Upstash Redis env vars (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), `NEXT_PUBLIC_APP_URL`, `QA-007` demo password rotation, PR #1 merge, post-deploy synthetic smoke tests, and Buildathon 2026 submission assets (`docs/slides.pdf`, `docs/architecture.png`, 3-minute demo video, README alignment, feedback form).

---

## PART 2 — Hackathon Requirements & Winning Strategy

- **Official Problem Statement:** **PS-02: Digital Khata for Neighbourhood Retail** (managing orders, credit, and customer history for small local shops).
- **Mandatory Selection Gate (Disqualification Check):** Geniffy must be integrated in the core flow demonstrating **Save -> Return -> Retrieve (`briefing()`/`context()`/`search()`) -> Continue**, with isolated spaces and no faked outputs.
- **Official Submission Requirements (`Downloads/README.md` + 7-Slide Template):**
  - 3-minute walkthrough video, live app URL (`https://dhandly.vercel.app/`), filled 7-slide PDF (`docs/slides.pdf`), architecture diagram (`docs/architecture.png`), Buildathon `README.md` with Geniffy table (`Save/Return/Retrieve/Continue`), `.env.example`, and developer feedback form.
  - *Official numerical scoring rubric weights:* **UNKNOWN** (not published in public problem-statement summary; evaluated qualitatively on Problem Fit & Real Impact, Memory Implementation Depth, and Working Live Demo).
- **Winning Strategy:** Highlight the **dual-source-of-truth architecture** (PostgreSQL for exact ₹ balances/stock/GST + Geniffy for cross-session customer context & memory correction on payment) and the **fail-closed financial safety** (idempotency, lease fencing, confirmation gates) rather than adding new unverified features.

---

## PART 3 — Complete Product Feature Audit

| Feature | User Problem | Implementation Status | Source Evidence | Testing Evidence | Remaining Work |
|---|---|---|---|---|---|
| Auth, Login & Shop RBAC | Multi-tenant shop access (`owner`/`manager`/`staff`) | **COMPLETE AND VERIFIED** | `src/lib/auth/context.ts`, `src/app/login/page.tsx` | `tests/phase3-security-integrity.test.ts` | Rotate `QA-007` demo passwords in Prod |
| Customers & Ledger (`customer_balances_v`) | Track dues/advances & prevent duplicates | **COMPLETE AND VERIFIED** | `src/app/api/customers/`, `0003`, `0009` | `tests/phase2-batch1-customers.test.ts` | None in code |
| Products & Stock Adjustments | Catalog & atomic stock tracking | **COMPLETE AND VERIFIED** | `src/app/api/products/`, `adjust_stock_tx` (`0010`) | `tests/postgres-integration.test.ts` | None in code |
| Orders (Create, Qty Edit, Add/Remove Item) | Chat & UI order management with GST | **COMPLETE AND VERIFIED** | `create_order_tx`, `correct_order_item_tx`, `add_order_item_tx` | `tests/p0-financial-safety.test.ts`, `tests/postgres-integration.test.ts` | None in code |
| Invoices (Standalone, Cancel, PDF) | Billing, cancellation reversal, PDF export | **COMPLETE AND VERIFIED** | `create_standalone_invoice_tx`, `cancel_invoice_tx`, `src/lib/pdf/invoice-pdf.ts` | `tests/phase2-batch2-cancel.test.ts`, `tests/postgres-integration.test.ts` | Live prod smoke check for PDF |
| Payments & Payment Corrections | Record & safely adjust payments | **COMPLETE AND VERIFIED** | `record_payment_tx`, `correct_payment_tx` (`0009`) | `tests/postgres-integration.test.ts` | None in code |
| Returns, Suppliers, Purchases, Expenses | Full wholesale ERP operations | **COMPLETE AND VERIFIED** | `create_product_return_tx`, `create_purchase_tx`, `record_supplier_payment_tx`, `create_expense_tx` | `tests/erp-upgrade.test.ts`, `tests/postgres-integration.test.ts` | None in code |
| AI Assistant & Tool Execution | Natural-language business ops | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `src/lib/ai/engine.ts`, `tools.ts`, `authorization.ts` | `tests/phase2-conversational-reliability.test.ts`; `live-ai-geniffy.test.ts` skipped locally | Run live E2E smoke test after Prod deploy |
| Geniffy Memory (`0.8.0`) | Cross-session customer recall & correction | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `src/lib/geniffy/memory.ts` | Unit-mocked in `p0-financial-safety`; `live-ai-geniffy.test.ts` skipped locally | Verify live Save/Return/Retrieve/Continue on Prod |
| Distributed Rate Limiting (Upstash) | Protect `/api/chat` & mutating routes | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `src/lib/rate-limit.ts` | Unit-tested; Prod Upstash env vars `UNVERIFIED` | Configure Upstash env vars in Vercel Prod |
| `/api/health` Schema Readiness | Detect DB, schema (`0001`–`0015`), Redis | **COMPLETE AND VERIFIED** | `src/app/api/health/route.ts`, `0015` | `tests/health-route.test.ts`, `tests/postgres-integration.test.ts` | Deploy PR #1 to `main` |
| Platform Admin (`/admin`) | Manage shops & users | **COMPLETE AND VERIFIED** | `src/app/admin/page.tsx`, `src/app/api/admin/` | `tests/phase3-security-integrity.test.ts` | Prod smoke test |

---

## PART 4 — File-by-File Technical Audit
- **Frontend (`src/app/`, `src/components/`):** `LandingPage.tsx`, `DhandlyWorkspace.tsx`, `ChatAssistant.tsx`, `ErpModules.tsx`, `StructuredModules.tsx`, `AdminConsole.tsx`, `DhandlyLogo.tsx`. Clean Next.js 15 App Router + Tailwind v4.
- **API (`src/app/api/`):** 20 routes using `requireShopContext()`, RBAC role checks, Zod validation, and `checkDistributedRateLimit()`.
- **Core Libs (`src/lib/`):** `ai/{engine,tools,authorization}.ts`, `db/{repository,erp-repository,local-store}.ts`, `finance/calculator.ts`, `geniffy/memory.ts`, `pdf/invoice-pdf.ts`, `rate-limit.ts`, `env.ts`.
- **Technical Debt / Fragile Areas:** `ai@4.3.19` + `zod@3.25.76` + `next@15.5.29` carry 10 `npm audit --omit=dev` advisories (deferred post-launch, all require SemVer major upgrades); `is_shop_member(uuid)` has mutable `search_path` (Supabase advisor `WARN`).

---

## PART 5 — Database and Production Readiness
- **Verified Live Supabase (`redykwktwjmqduumqyjb`):** `check_schema_readiness()` returns `{"ready": true, "missingTables": [], "missingViews": [], "missingColumns": [], "missingRpcs": []}`. All 29 tables have `rls_enabled: true`; `0013`–`0015` are tracked in `supabase_migrations.schema_migrations`; leftover 5-arg `correct_order_item_tx` overload was removed; `uq_customers_shop_lower_name` is active.
- **Verified Live Vercel (`https://dhandly.vercel.app/api/health`):** `200 OK` on old `main` with `supabaseConfigured`, `supabaseAdminConfigured`, `geniffyConfigured`, `aiConfigured` (`google`) = `true`, `localDemoEnabled` = `false`.
- **Unverified / Blocked:** `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `NEXT_PUBLIC_APP_URL` in Vercel Production; Supabase Backup/PITR status; `QA-007` demo credential rotation.

---

## PART 6 — Security and Dependency Audit (Tasks 3 & 4)
- `npm audit --omit=dev`: `10` total (`9 high`, `1 moderate`, `0 critical`) across 552 prod dependencies (`ai@4.3.19`, `@ai-sdk/google@1.2.22`, `@ai-sdk/openai@1.3.24`, `@ai-sdk/provider-utils@2.2.8`, `@ai-sdk/react@1.2.12`, `@ai-sdk/ui-utils@1.2.11`, `jsondiffpatch@0.6.0`, `zod@3.25.76`, `next@15.5.29` -> nested `postcss@8.4.31`).
- `geniffy@0.8.0`, `@supabase/supabase-js@2.49.4`, `@supabase/ssr@0.6.1`, `pdf-lib@1.17.1` have **0 vulnerabilities**.
- All 10 advisories require SemVer major upgrades (`ai@7.1.7`, `zod@4.6.7`, `next@16.5.2`) and are safely deferred to two post-launch PRs.

---

## PART 7 — Testing and Quality Evidence
- `npm run typecheck`: **PASS** (0 errors).
- `npm run lint`: **PASS** (0 warnings/errors).
- `npm test`: **10/12 files passed (77 passed, 19 skipped)**:
  - `tests/postgres-integration.test.ts` (10/10 on PGlite `0001`–`0015`, including 12 negative & overload tests).
  - `tests/health-route.test.ts` (4/4).
  - **Skipped locally:** `tests/postgres-concurrency.test.ts` (17 skipped without `TEST_DATABASE_URL`, runs in CI PG16) and `tests/live-ai-geniffy.test.ts` (2 skipped without `LIVE_VERIFY=true`).

---

## PART 8 — Deployment and Launch Audit
**Exact Launch Sequence:**
1. Verify Supabase PITR & take manual snapshot.
2. Configure `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `NEXT_PUBLIC_APP_URL=https://dhandly.vercel.app` in Vercel Production.
3. Rotate `QA-007` demo passwords in Supabase Auth.
4. Merge PR #1 (`fix/p0-remediation-phase-1` -> `main`).
5. Verify `GET https://dhandly.vercel.app/api/health` returns `dbConnected: true, schemaReady: true, redisReady: true` and run synthetic smoke tests (Auth, Order, Payment, PDF, Geniffy Save/Return/Retrieve/Continue).

---

## PART 9 — Remaining Work Master Roadmap (Whole-Number Phases Only)

- **Phase 1 (Mandatory for Safe Production Launch):** Configure Upstash Redis + `NEXT_PUBLIC_APP_URL` in Vercel Prod, verify Backup/PITR, rotate `QA-007` credentials, merge PR #1, run synthetic smoke tests.
- **Phase 2 (Mandatory for Hackathon Submission):** Create `docs/slides.pdf` (7-slide Buildathon template), `docs/architecture.png`, record 3-minute demo video (showing Geniffy Save -> Return -> Retrieve -> Continue), update `README.md` with Buildathon 2026 template, submit developer feedback form.
- **Phase 3 (High-Value Post-Launch Maintenance):** Upgrade `ai` + `@ai-sdk/*` + `zod` (Batch 1) and `next` 16 (Batch 2); harden `customer_balances_v` (`security_invoker = true`) and `is_shop_member` (`search_path`) + enable Auth leaked-password protection.
- **Phase 4 (Future Product Enhancements — Deferred):** Multilingual support (`en`, `bn` বাংলা, `hi` हिन्दी) and relational customer-specific purchase memory (`DHANDLY_FUTURE_REQUIREMENTS.md`).

---

## PART 10 — Product Differentiation & Demo Strategy
- **Strongest Differentiator:** PostgreSQL authoritative financial ledger + Geniffy persistent customer memory with **active payment memory correction** (`correctCustomerPaymentMemory()`) and fail-closed idempotency/confirmation gates.
- **Weakest Part:** Hackathon submission packaging (`docs/slides.pdf`, `docs/architecture.png`, 3-min video, Buildathon README) is not yet assembled, and PR #1 is not yet live on `https://dhandly.vercel.app/`.
- **Recommended 3-Minute Demo Storyline:**
  1. **Save:** Shopkeeper chats *"Priya ordered 5 kg rice and 2 kg sugar, paid ₹200"* -> confirms -> PostgreSQL creates order/invoice/ledger + Geniffy saves `[customer:<id>]` memory.
  2. **Return:** Open a fresh conversation/session later.
  3. **Retrieve & Continue:** Ask *"Same as last time for Priya, plus 2 kg atta"* -> Geniffy `briefing()` recalls Priya's history -> AI drafts repeat order + addition -> confirms -> records payment & Geniffy corrects balance memory -> download PDF invoice.
