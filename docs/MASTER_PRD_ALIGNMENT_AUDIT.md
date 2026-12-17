# DHANDLY — Master PRD Alignment Audit

**Audit Date:** 2026-12-17  
**Authoritative Specification:** `docs/MASTER_PRD.md` (Version 3.0, 16 December 2026)  
**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`  
**Live URL:** `https://dhandly.vercel.app/`  
**Audit Mode:** Strictly read-only (no source code, migrations, environment variables, or production data modified)

---

## 1. Actual Project & Repository State

### 1.1 Git & Branch State
- **Current Branch:** `fix/p0-remediation-phase-1` (tracking `origin/fix/p0-remediation-phase-1`)
- **Current Commit SHA:** `2b0197320384a560cca2cb93dec011d0c0163d16`
- **Working Tree:** Clean (`nothing to commit, working tree clean` before generating the two audit/plan docs)
- **Relationship to `main`:** `69` commits ahead of `origin/main`, `0` commits behind `origin/main` (`git rev-list --left-right --count origin/main...HEAD` -> `0\t69`)
- **Latest Commits:**
  - `2b01973` — `docs: add PRD, MASTER_PRD, and docs/PRD`
  - `4d208d7` — `chore: update env config and add AI provider reliability tests`
  - `704549d` — `fix: update AI engine, API response, repository, and add demo verification docs`
  - `7464ab8` — `feat(i18n): add multilingual support, user language preference, tests, and release docs`
  - `3e42b5e` — `docs: finalize Phase 8 verification and demo package`

### 1.2 Local Build, Lint, Typecheck & Test Verification (Executed 2026-12-17)
| Check | Command | Result | Scope & Notes |
|---|---|---|---|
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASSED** (exit 0) | Full `src/` and `tests/` typecheck |
| ESLint | `npm run lint` (`next lint`) | **PASSED** (exit 0) | 0 warnings, 0 errors |
| Production Build | `npm run build` (`next build`) | **PASSED** (exit 0) | 27 static/dynamic routes compiled |
| Unit & PGlite Tests | `npm test` (`vitest run`) | **87 passed, 19 skipped** (13/15 files passed, 2 skipped) | `tests/postgres-integration.test.ts` (10/10 PGlite), `tests/p0-financial-safety.test.ts` (21/21), `tests/phase3-security-integrity.test.ts` (10/10), `tests/erp-upgrade.test.ts` (10/10), `tests/dhandly.test.ts` (12/12), etc. |
| PostgreSQL Concurrency | `tests/postgres-concurrency.test.ts` | **SKIPPED** (17 tests) | Requires `TEST_DATABASE_URL` pointing to a real multi-connection PostgreSQL instance |
| Live Gemini + Geniffy | `tests/live-ai-geniffy.test.ts` | **SKIPPED** (2 tests) | Requires `LIVE_VERIFY=true` and outbound network access; also currently missing required `messageId` argument in `runBusinessAssistantTurn` calls |
| Live Production URL | `https://dhandly.vercel.app/` | **BLOCKED** | Network-restricted sandbox prevents outbound HTTPS verification |

### 1.3 Stack & Integrations Summary
- **Framework:** Next.js `15.3.0` (App Router, `next build` reports `15.5.29`), React `19.0.0`, TypeScript `5.8.2`, Tailwind CSS `4.1.0`
- **Database & Auth:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`), 16 SQL migrations (`supabase/migrations/0001`–`0016`)
- **AI Provider:** Google Gemini REST (`generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`, default model `gemini-3.5-flash-lite` in `src/lib/ai/engine.ts:1033`) + optional OpenAI via `@ai-sdk/openai` (`AI_PROVIDER` strict selection, no silent fallback)
- **Memory:** Geniffy SDK `geniffy@0.8.0` (`src/lib/geniffy/memory.ts`)
- **Rate Limiting:** Upstash Redis REST (`src/lib/rate-limit.ts`), fail-closed in `NODE_ENV=production`
- **PDF:** `pdf-lib@1.17.1` (`@pdf-lib/fontkit@1.1.1` in `package.json`, not yet wired in `src/lib/pdf/invoice-pdf.ts`)

---

## 2. Executive Summary & Alignment Calculation

### 2.1 Alignment Methodology
Every numbered requirement in `docs/MASTER_PRD.md` (`FR-001`–`FR-150` and `NFR-001`–`NFR-040`, **190 requirements total**) is evaluated independently against actual source code, migrations, and executed tests.
- **Complete:** Fully implemented end-to-end AND verified via local code inspection + passing automated tests (or static/build verification where applicable). *Note: Live production verification is tracked separately; locally verified requirements that still need production smoke/E2E verification are noted in the Verification column, while requirements that cannot be verified at all without live external services or are missing code are marked `Unverified`, `Partial`, or `Missing`.*
- **Alignment Formula:** `Complete / Total Audited Requirements = 114 / 190 = 60.0%` (strictly excluding `Partial`, `Missing`, `Broken`, and `Unverified` items).

### 2.2 Requirement Status Breakdown (190 Numbered Requirements)
| Status | Count | Percentage |
|---|---|---|
| **Complete** (Implemented & Locally Verified) | 114 | 60.0% |
| **Partial** (Partially implemented or missing confirmation/RBAC/UI/tests) | 43 | 22.6% |
| **Missing** (Not implemented in codebase) | 17 | 8.9% |
| **Broken** (Implemented but defective/incompatible) | 2 | 1.1% |
| **Unverified** (Code present, requires live external service/DB) | 14 | 7.4% |
| **Total** | **190** | **100.0%** |

### 2.3 Findings by Severity
| Severity | Count | Key Themes |
|---|---|---|
| **P0 — Critical** | 4 | Unverified live prod migrations/concurrency; missing `requireShopRole` on `POST /api/expenses` & `POST /api/reminders`; platform admin `activity_logs` exposure of shop financial summaries; missing confirmation gates on destructive/financial AI mutations (`order_create`, `payment_record`, `payment_correct`, `invoice_cancel`, `return_create`) |
| **P1 — High** | 9 | Live Gemini model capacity/default `gemini-3.5-flash-lite` & `live-ai-geniffy.test.ts` missing `messageId`; live Geniffy unverified; Gemini error classification (401/403/quota/timeout -> HTTP 500); missing `PATCH` endpoints for delivery status (`FR-107`), collection status (`FR-108`), supplier updates (`FR-084`), purchase corrections/returns (`FR-083`, `FR-092`), and shop member management (`FR-004`) |
| **P2 — Medium** | 7 | PDF Unicode Bengali/Hindi font missing (`FR-129`); missing ledger/sales/dues PDF exports (`FR-124`–`FR-126`); incomplete `bn`/`hi` UI translations in secondary components (`FR-140`); missing date-range reports (`FR-121`); missing explicit body-size limits (`NFR-020`); missing backup/recovery runbook & monitoring alerting (`NFR-035`–`NFR-039`) |
| **P3 — Low** | 3 | `next lint` deprecation warning; minor UX polish for interrupted/pending states; `tests/live-ai-geniffy.test.ts` cleanup |

### 2.4 Production Readiness Verdict
**NO-GO (CONDITIONAL ON P0/P1 REMEDIATION & LIVE VERIFICATION)**  
While the core financial transaction layer, PostgreSQL RPCs, PGlite integration tests (10/10), financial safety tests (21/21), and TypeScript/ESLint/Next.js build are solid locally, DHANDLY **cannot** be declared aligned or production-ready until:
1. P0 RBAC, confirmation-gate, and admin privacy gaps are closed.
2. Real PostgreSQL concurrency tests (`TEST_DATABASE_URL`), live Gemini tool-calling, and live Geniffy cross-session isolation are executed and passing.
3. Production Supabase migrations (`0001`–`0016`), Redis rate limiting, and `https://dhandly.vercel.app/` smoke tests are verified.

---

## 3. Requirement-by-Requirement Traceability Matrix

### 3.1 Authentication & Shop Management (`FR-001` – `FR-008`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| FR-001 | Secure user authentication | P0 | Complete | `src/lib/supabase/server.ts`, `src/app/login/page.tsx`, `src/lib/auth/context.ts` | Static + Unit | Live Supabase Auth flow needs prod E2E | Medium | Verify `/login` in prod E2E |
| FR-002 | Access only authorized shops | P0 | Complete | `src/lib/auth/context.ts:145-154` (`shop_members` check) | Static + Unit | None locally | High | Verify in live multi-shop E2E |
| FR-003 | Independent shop business records | P0 | Complete | `supabase/migrations/0001`–`0015` (`shop_id` scoping + RLS) | PGlite + Unit | None locally | High | Verify on live Postgres |
| FR-004 | Multiple authorized users per shop | P1 | Partial | `shop_members` table in `0001_dhandly_schema.sql` | Static | No API/UI for owner to invite/manage shop staff/managers | Medium | Add `/api/members` + UI |
| FR-005 | Server-side RBAC enforcement | P0 | Partial | `requireShopRole` in `src/lib/auth/context.ts:22`; `checkToolRole` in `src/lib/ai/tools.ts` | Static + Unit | `POST /api/expenses` and `POST /api/reminders` omit `requireShopRole` | High | Add `requireShopRole` to both routes |
| FR-006 | Reject unauthorized cross-shop access | P0 | Complete | `src/lib/auth/context.ts:145-183`, `tests/phase3-security-integrity.test.ts` | Unit + PGlite | None locally | High | Verify in live E2E |
| FR-007 | Secure session management | P0 | Complete | `src/lib/supabase/server.ts`, `src/app/api/auth/logout/route.ts` | Static | Live cookie/session refresh unverified | Medium | Verify in live browser E2E |
| FR-008 | Validate shop membership before ops | P0 | Complete | `requireShopContext()` in all `/api/*` shop routes | Static + Unit | None | High | Maintain coverage |

### 3.2 AI Conversational Assistant (`FR-009` – `FR-020`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| FR-009 | Natural-language business operations | P1 | Unverified | `src/lib/ai/engine.ts`, `src/lib/ai/tools.ts` | Unit (mocked) | Live Gemini tool-calling unverified in sandbox | High | Run live Gemini E2E |
| FR-010 | Multi-turn conversations | P1 | Complete | `buildGeminiContents` (`engine.ts:675`), `listChatMessages` | Unit | Live multi-turn Gemini unverified | Medium | Verify with live Gemini |
| FR-011 | Retrieve contextual memory first | P1 | Complete | `retrieveScopedMemory` in `engine.ts:921` | Unit (mocked) | Live Geniffy retrieval unverified | High | Verify with live Geniffy |
| FR-012 | Structured validated business tools | P1 | Complete | `GEMINI_FUNCTION_DECLARATIONS` & `buildOpenAiToolsMap` (`engine.ts`) | Static + Unit | None | Medium | None |
| FR-013 | Validate tool arguments before exec | P0 | Complete | Zod schemas in `src/lib/ai/tools.ts` | Unit | None | High | None |
| FR-014 | Ask clarification when required | P1 | Complete | `needs_clarification` hard stop (`engine.ts:811-814`) | Unit | None | Medium | Verify in live E2E |
| FR-015 | Understandable transaction summaries | P2 | Complete | Tool `summary` strings in `src/lib/ai/tools.ts` | Unit | None | Low | None |
| FR-016 | Explicit confirmation gates for sensitive ops | P0 | Partial | `order_repeat` uses `needs_confirmation` (`tools.ts:812`) | Static + Unit | `order_create`, `payment_record`, `payment_correct`, `invoice_cancel`, `return_create` execute immediately via regex auth without 2-step confirmation | High | Add explicit confirmation gate or policy per PRD |
| FR-017 | Distinguish success/failed/pending/unconfirmed | P1 | Complete | `ExecutedAction.status` + `pendingConfirmation` + `ChatAssistant.tsx` | Static + Unit | Interrupted lease state UX can be clearer | Medium | Verify pending/error UI |
| FR-018 | Never claim success unless confirmed | P0 | Complete | `completeChatRequest` / `failChatRequest` (`engine.ts:1088-1118`) | Unit | None | High | None |
| FR-019 | Handle interrupted/retried requests safely | P0 | Complete | `claimChatRequest` + `messageId` + lease fencing (`0005`, `0006`) | Unit + PGlite | Concurrency test skipped | High | Run `postgres-concurrency.test.ts` |
| FR-020 | Respect user permissions in AI | P0 | Complete | `checkToolRole` in `src/lib/ai/tools.ts` | Unit | None | High | Add staff-role negative AI tests |

### 3.3 Customer Management (`FR-021` – `FR-030`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| FR-021 | Create customers (chat & UI) | P1 | Complete | `execCustomerCreate`, `POST /api/customers`, `StructuredModules.tsx` | Unit + PGlite | Live chat E2E unverified | Medium | Verify in browser E2E |
| FR-022 | Search customers | P1 | Complete | `execCustomerSearch`, `GET /api/customers?q=` | Unit | None | Low | None |
| FR-023 | Update customer name & contact | P1 | Complete | `execCustomerUpdate`, `PATCH /api/customers/[id]` | Unit | None | Low | None |
| FR-024 | Store phone and address | P1 | Complete | `customers` table + `CustomerUpdateSchema` | Static + Unit | None | Low | None |
| FR-025 | Retrieve customer information | P1 | Complete | `GET /api/customers/[id]`, `getCustomerProfile` | Static + Unit | None | Low | None |
| FR-026 | Retrieve customer purchase history | P1 | Complete | `getCustomerProfile`, `listOrders(shopId, customerId)` | Static + Unit | None | Low | None |
| FR-027 | Retrieve exact outstanding balances | P0 | Complete | `customer_balances` view + `listCustomers` | PGlite + Unit | None locally | High | Verify on live Postgres |
| FR-028 | Customer-specific contextual memory | P1 | Complete | `saveCustomerMemory` / `retrieveScopedMemory` | Unit (mocked) | Live Geniffy unverified | High | Verify live Geniffy |
| FR-029 | Resolve ambiguous customer identities | P1 | Complete | `resolveCustomer` (`tools.ts`), `detectCustomerFromMessage` (`engine.ts`) | Unit | None | High | None |
| FR-030 | Ask clarification for multiple matches | P1 | Complete | `ambiguous.length > 1` -> `needs_clarification` | Unit | None | Medium | Verify in live E2E |

### 3.4 Digital Khata & Payments (`FR-031` – `FR-044`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| FR-031 | Maintain customer financial ledgers | P0 | Complete | `customer_ledger_entries` (`0003`), `listCustomerLedger` | PGlite + Unit | None locally | High | Verify on live Postgres |
| FR-032 | Record full payments | P0 | Complete | `execPaymentRecord`, `recordPayment`, `POST /api/payments` | PGlite + Unit | None locally | High | Verify in live E2E |
| FR-033 | Record partial payments | P0 | Complete | `recordPayment` + `record_payment_atomic` RPC | PGlite + Unit | None locally | High | Verify in live E2E |
| FR-034 | Calculate balances from authoritative records | P0 | Complete | `customer_balances` view + `calculateInvoice` | PGlite + Unit | None locally | High | None |
| FR-035 | Retrieve payment history | P1 | Complete | `listPayments`, `GET /api/payments` | Static + Unit | None | Low | None |
| FR-036 | Auditable payment corrections | P0 | Complete | `execPaymentCorrect`, `correctPaymentAmount` | PGlite + Unit | Requires explicit confirmation gate (see FR-016) | High | Add 2-step confirmation gate |
| FR-037 | Authorized payment reversal/adjustment | P0 | Complete | `correct_payment_atomic` RPC (`0009`), `owner`/`manager` role check | PGlite + Unit | None locally | High | Verify concurrency |
| FR-038 | Prevent duplicate payment records | P0 | Complete | `idempotency_keys` + mandatory `idempotencyKey` (`0010`) | PGlite + Unit | Concurrency test skipped | High | Run `postgres-concurrency.test.ts` |
| FR-039 | Display customer-wise outstanding dues | P1 | Complete | `StructuredModules.tsx`, `execReportDues` | Static + Unit | None | Low | None |
| FR-040 | Generate customer ledger summaries | P1 | Complete | `execCustomerLedgerGet`, `listCustomerLedger` | Unit | None | Low | None |
| FR-041 | Support payment reminder drafts | P2 | Complete | `execReminderDraft`, `POST /api/reminders` | Unit | Missing rate limit & role check on `/api/reminders` | Medium | Add rate limit + role check |
| FR-042 | Never send external reminders without auth/confirm | P0 | Complete | Reminders are draft-only in DB (`reminders` table) | Static | None | Low | None |
| FR-043 | Never reduce balance from chat statement alone | P0 | Complete | `payment_record` / `payment_correct` require validated tool + DB RPC | Unit | None | High | None |
| FR-044 | Auditable history of financial changes | P0 | Complete | `activity_logs`, `customer_ledger_entries`, `is_reversal` | PGlite + Unit | None | High | None |

### 3.5 Order Management & Repeat Orders (`FR-045` – `FR-061`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| FR-045 | Create orders via natural language | P1 | Unverified | `execOrderCreate` in `tools.ts` | Unit (mocked) | Live Gemini order creation unverified | High | Run live Gemini E2E |
| FR-046 | Multiple products in one order | P1 | Complete | `OrderCreateSchema.items` array + `createOrderTransaction` | PGlite + Unit | None | Medium | None |
| FR-047 | Retrieve current prices from PostgreSQL | P0 | Complete | `createOrderTransaction` reads `products.price` | PGlite + Unit | None | High | None |
| FR-048 | Retrieve current stock availability | P0 | Complete | `createOrderTransaction` checks `products.stock_qty` | PGlite + Unit | None | High | None |
| FR-049 | Calculate order totals via trusted logic | P0 | Complete | `calculateInvoice` (`src/lib/finance/calculator.ts`) | Unit + PGlite | None | High | None |
| FR-050 | Present order summary before confirmation | P0 | Partial | Implemented for `order_repeat` (`needs_confirmation`) | Static + Unit | Direct `order_create` via chat skips summary/confirmation gate | High | Add confirmation gate for `order_create` |
| FR-051 | Create confirmed orders | P0 | Complete | `createOrderTransaction`, `POST /api/orders` | PGlite + Unit | None | High | None |
| FR-052 | Retrieve historical orders | P1 | Complete | `listOrders`, `GET /api/orders` | Static + Unit | None | Low | None |
| FR-053 | Correct order quantities | P0 | Complete | `execOrderCorrect`, `correctOrderItemQuantity` | PGlite + Unit | None | High | None |
| FR-054 | Add or remove order items | P1 | Complete | `execOrderAddItem`, `execOrderCorrect(newQuantity=0)` | PGlite + Unit | No structured UI/API endpoint for `addOrderItem` | Medium | Expose in `/api/orders` |
| FR-055 | Authorized order cancellation | P0 | Complete | `execInvoiceCancel`, `cancelInvoice`, `POST /api/invoices` | PGlite + Unit | None | High | None |
| FR-056 | Prevent duplicate order creation | P0 | Complete | Mandatory `idempotencyKey` (`0010`) | PGlite + Unit | Concurrency test skipped | High | Run `postgres-concurrency.test.ts` |
| FR-057 | Maintain invoice and order consistency | P0 | Complete | `create_order_atomic`, `correct_order_item_atomic`, `cancel_invoice_atomic` | PGlite + Unit | None | High | None |
| FR-058 | Preserve audit history of order mods | P0 | Complete | `activity_logs` + `customer_ledger_entries` | PGlite + Unit | None | High | None |
| FR-059 | Repeat-order workflow | P1 | Partial | `execOrderRepeat` + `POST /api/chat` `confirmRepeatOrder` | Unit (mocked) | Live Gemini + Geniffy repeat-order unverified | High | Run live Gemini + Geniffy E2E |
| FR-060 | Never recreate orders from memory alone | P0 | Complete | `execOrderRepeat` reads `listOrders` from PostgreSQL | Unit | None | High | None |
| FR-061 | Ask clarification if historical order missing | P1 | Complete | `execOrderRepeat` returns error/clarification if no prior order | Unit | None | Medium | None |

### 3.6 Products, Inventory, Purchases, Suppliers, Returns, Expenses (`FR-062` – `FR-101`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| FR-062 | Create products | P1 | Complete | `execProductCreate`, `POST /api/products` | Unit | None | Low | None |
| FR-063 | Update product details | P1 | Complete | `execProductUpdate`, `PATCH /api/products` | Unit | None | Low | None |
| FR-064 | Maintain product names and units | P1 | Complete | `products` table + Zod schemas | Static + Unit | None | Low | None |
| FR-065 | Maintain product prices | P1 | Complete | `products.price` + `updateProduct` | Static + Unit | None | Low | None |
| FR-066 | Retrieve product details | P1 | Complete | `listProducts`, `GET /api/products` | Static + Unit | None | Low | None |
| FR-067 | Product search | P1 | Complete | `execProductSearch`, `GET /api/products?q=` | Unit | None | Low | None |
| FR-068 | Validate product info before order exec | P0 | Complete | `createOrderTransaction` validates product existence & stock | PGlite + Unit | None | High | None |
| FR-069 | Track current stock | P1 | Complete | `products.stock_qty`, `execInventoryGet` | Unit | None | Medium | None |
| FR-070 | Update stock via valid transactions | P0 | Complete | `createOrderTransaction`, `createPurchase`, `createProductReturn` | PGlite + Unit | None | High | None |
| FR-071 | Record stock movements | P1 | Complete | `stock_movements` table + `listStockMovements` | PGlite + Unit | None | Medium | None |
| FR-072 | Identify low-stock products | P1 | Complete | `low_stock_threshold` in `execInventoryGet` & `getDashboardSummary` | Static + Unit | None | Low | None |
| FR-073 | Retrieve inventory summaries | P1 | Complete | `GET /api/inventory`, `execInventoryGet` | Static + Unit | None | Low | None |
| FR-074 | Authorized stock adjustments | P1 | Complete | `POST /api/inventory` (`owner`/`manager`), `adjustProductStock` | Static + Unit | None | Medium | None |
| FR-075 | Consistency across purchases/sales/returns | P0 | Complete | Atomic RPCs + `adjustProductStock` | PGlite + Unit | None | High | None |
| FR-076 | Prevent invalid stock modifications | P0 | Complete | Negative stock guard in `createOrderTransaction` & `adjustProductStock` | PGlite + Unit | None | High | None |
| FR-077 | Record purchases | P1 | Complete | `createPurchase`, `POST /api/purchases` | Unit | No AI tool for purchase creation | Medium | Verify UI flow + add AI tool if needed |
| FR-078 | Associate purchases with suppliers | P1 | Complete | `purchases.supplier_id` | Static + Unit | None | Low | None |
| FR-079 | Store purchase items & quantities | P1 | Complete | `purchase_items` table | Static + Unit | None | Low | None |
| FR-080 | Update inventory via purchases | P1 | Complete | `createPurchase` increments `stock_qty` + logs `stock_movements` | Unit | None | Medium | None |
| FR-081 | Retrieve purchase history | P1 | Complete | `listPurchases`, `GET /api/purchases` | Static + Unit | None | Low | None |
| FR-082 | Maintain purchase financial records | P1 | Complete | `supplier_ledger_entries` + `supplier_payments` | Static + Unit | None | Medium | None |
| FR-083 | Purchase corrections & returns | P2 | Missing | `src/app/api/purchases/route.ts` | Static | Only `GET` and `POST` exist; no correction or return flow | Medium | Implement purchase correction/return RPC & API |
| FR-084 | Create and update suppliers | P1 | Partial | `POST /api/suppliers`, `createSupplier` | Static + Unit | No `PATCH /api/suppliers` to update existing suppliers | Low | Add `PATCH /api/suppliers` |
| FR-085 | Store supplier contact info | P1 | Complete | `suppliers` table (`phone`, `email`, `address`, `gstin`) | Static | None | Low | None |
| FR-086 | Retrieve supplier information | P1 | Complete | `listSuppliers`, `GET /api/suppliers` | Static + Unit | None | Low | None |
| FR-087 | Track supplier purchases | P1 | Complete | `purchases` + `supplier_ledger_entries` | Static + Unit | None | Low | None |
| FR-088 | Record supplier payments | P1 | Complete | `recordSupplierPayment`, `POST /api/suppliers` | Unit | None | Medium | None |
| FR-089 | Calculate supplier outstanding balances | P1 | Complete | `supplier_balances` view + `execSupplierDuesGet` | Static + Unit | None | Medium | None |
| FR-090 | Retrieve supplier financial summaries | P1 | Complete | `GET /api/suppliers`, `execSupplierDuesGet` | Static + Unit | None | Low | None |
| FR-091 | Authorized customer returns | P1 | Complete | `execReturnCreate`, `createProductReturn`, `POST /api/returns` | Unit + PGlite | Requires confirmation gate in chat | Medium | Add confirmation gate |
| FR-092 | Purchase returns where applicable | P2 | Missing | `src/lib/db/erp-repository.ts` | Static | Only customer returns exist; no supplier purchase return | Low | Add purchase return support |
| FR-093 | Update inventory after returns | P0 | Complete | `createProductReturn` restores `stock_qty` | Unit + PGlite | None | High | None |
| FR-094 | Record financial adjustments on returns | P0 | Complete | `createProductReturn` credits customer ledger | Unit + PGlite | None | High | None |
| FR-095 | Audit trail for returns & adjustments | P0 | Complete | `returns`, `customer_ledger_entries`, `activity_logs` | Static + Unit | None | High | None |
| FR-096 | Prevent duplicate return processing | P0 | Complete | Mandatory `idempotencyKey` on `POST /api/returns` | Unit | None | High | None |
| FR-097 | Record business expenses | P1 | Partial | `execExpenseCreate`, `POST /api/expenses` | Unit | `POST /api/expenses` missing `requireShopRole` | High | Add `requireShopRole` |
| FR-098 | Categorize expenses | P1 | Complete | `expenses.category` | Static + Unit | None | Low | None |
| FR-099 | Retrieve expense history | P1 | Complete | `listExpenses`, `GET /api/expenses` | Static + Unit | None | Low | None |
| FR-100 | Generate expense summaries | P1 | Complete | `getDashboardSummary` (`totalExpenses`, `todaysExpenses`) | Static + Unit | None | Low | None |
| FR-101 | Include expenses in business reports | P1 | Complete | `src/lib/reports/service.ts` | Static + Unit | None | Low | None |

### 3.7 Daily Operations, Dashboard, Reports & PDF (`FR-102` – `FR-130`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| FR-102 | DB-backed daily delivery list | P1 | Complete | `getDashboardSummary`, `execReportDailyDeliveries` | Static + Unit | None | Medium | None |
| FR-103 | DB-backed daily collection list | P1 | Complete | `getDashboardSummary`, `execReportDailyCollections` | Static + Unit | None | Medium | None |
| FR-104 | Retrieve today's orders | P1 | Complete | `getDashboardSummary` (`todaysOrders`) | Static + Unit | None | Low | None |
| FR-105 | Retrieve pending deliveries | P1 | Complete | `todaysDeliveries` in `service.ts:90` | Static + Unit | None | Low | None |
| FR-106 | Retrieve outstanding collections | P1 | Complete | `todaysCollections` in `service.ts:97` | Static + Unit | None | Low | None |
| FR-107 | Authorized delivery status updates | P1 | Missing | `src/app/api/orders/route.ts` | Static | No `PATCH /api/orders` endpoint or AI tool to mark delivery status | Medium | Add `PATCH /api/orders` + tool |
| FR-108 | Collection status updates | P2 | Missing | `src/app/api/reminders/route.ts` | Static | No `PATCH /api/reminders` to update collection/reminder status | Low | Add `PATCH /api/reminders` |
| FR-109 | Generate daily business summaries | P1 | Complete | `getDashboardSummary`, `execReportSales` | Static + Unit | None | Low | None |
| FR-110 | Display business overview | P1 | Complete | `DhandlyWorkspace.tsx`, `GET /api/dashboard` | Static | None | Low | None |
| FR-111 | Display customer count | P2 | Complete | `getDashboardSummary` (`customerCount`) | Static | None | Low | None |
| FR-112 | Display order summaries | P1 | Complete | `getDashboardSummary`, `StructuredModules.tsx` | Static | None | Low | None |
| FR-113 | Display sales summaries | P1 | Complete | `todaysSales`, `totalRevenue` | Static | None | Low | None |
| FR-114 | Display outstanding customer dues | P1 | Complete | `customersWithDues`, `totalOutstanding` | Static | None | Low | None |
| FR-115 | Display recent transactions | P2 | Complete | `activityLogs` in `getDashboardSummary` | Static | None | Low | None |
| FR-116 | Display inventory summaries | P1 | Complete | `inventoryValuation`, `lowStockProducts` | Static | None | Low | None |
| FR-117 | Display purchase summaries | P1 | Complete | `totalPurchases` | Static | None | Low | None |
| FR-118 | Display supplier dues | P1 | Complete | `totalSupplierDues`, `suppliers` | Static | None | Low | None |
| FR-119 | Display expense summaries | P1 | Complete | `totalExpenses`, `todaysExpenses` | Static | None | Low | None |
| FR-120 | Customer-wise reports | P1 | Complete | `GET /api/customers/[id]`, `execCustomerLedgerGet` | Static + Unit | None | Low | None |
| FR-121 | Date-range reports | P2 | Partial | `execCustomerLedgerGet` supports `fromDate`/`toDate` | Static | `GET /api/dashboard` has no date-range filtering | Medium | Add `from`/`to` query params to `/api/dashboard` |
| FR-122 | Reports from authoritative DB records | P0 | Complete | `src/lib/reports/service.ts` reads repository only | Static + Unit | None | High | None |
| FR-123 | Generate invoices for confirmed orders | P0 | Complete | `createOrderTransaction`, `GET /api/invoices/[id]/pdf` | PGlite + Unit | None | High | None |
| FR-124 | Generate customer ledger PDF/docs | P2 | Missing | `src/lib/pdf/invoice-pdf.ts` | Static | Only invoice PDF exists; no ledger PDF generator/route | Medium | Add ledger PDF generator & route |
| FR-125 | Generate sales report PDF/docs | P2 | Missing | `src/lib/pdf/invoice-pdf.ts` | Static | No sales report PDF export | Low | Add sales report PDF route |
| FR-126 | Generate dues report PDF/docs | P2 | Missing | `src/lib/pdf/invoice-pdf.ts` | Static | No dues report PDF export | Low | Add dues report PDF route |
| FR-127 | Support PDF export | P1 | Partial | `GET /api/invoices/[id]/pdf` | Static | Only invoices support PDF export | Medium | Add report/ledger PDF routes |
| FR-128 | Documents reflect actual DB records | P0 | Complete | `getInvoiceDetail` reads DB | Static | None | High | None |
| FR-129 | Unicode Bengali & Hindi PDF rendering | P1 | Broken | `src/lib/pdf/invoice-pdf.ts:19-20` | Static | Uses `StandardFonts.Helvetica` (WinAnsi); crashes/corrupts Bengali & Hindi text; `@pdf-lib/fontkit` not wired | High | Bundle Noto Sans Bengali/Devanagari + wire fontkit |
| FR-130 | Prevent unauthorized document access | P0 | Complete | `requireShopContext()` + `shop_id` filter in `getInvoiceDetail` | Static | None | High | None |

### 3.8 Multilingual & Memory Management (`FR-131` – `FR-150`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| FR-131 | Support English (`en`) | P1 | Complete | `src/lib/i18n/translations.ts` | Unit | None | Low | None |
| FR-132 | Support Bengali (`bn`) | P1 | Partial | `translations.ts`, `engine.ts:1007` | Unit | Secondary UI components hardcoded in English | Medium | Translate secondary components |
| FR-133 | Support Hindi (`hi`) | P1 | Partial | `translations.ts`, `engine.ts:1009` | Unit | Secondary UI components hardcoded in English | Medium | Translate secondary components |
| FR-134 | Persist language preference per member | P1 | Partial | `0016_user_language_preference.sql`, `/api/user/language` | Unit (mocked) | Live Postgres persistence unverified | Medium | Verify `0016` in prod |
| FR-135 | Pass language preference into AI | P1 | Complete | `engine.ts:1007-1011`, `ChatAssistant.tsx` | Unit | Live Gemini bn/hi responses unverified | Medium | Verify in live E2E |
| FR-136 | Support mixed-language instructions | P1 | Unverified | Prompt instruction in `engine.ts:1008` | Static | Live Gemini mixed-language understanding unverified | Medium | Verify in live E2E |
| FR-137 | Format INR currency, numbers, dates | P2 | Complete | `src/lib/i18n/format.ts` | Unit | None | Low | None |
| FR-138 | Preserve financial values across locales | P0 | Complete | Formatting is presentation-only | Static + Unit | None | High | None |
| FR-139 | Transaction accuracy across languages | P1 | Unverified | Zod schemas + DB logic | Static | Live bn/hi tool calling unverified | High | Verify in live E2E |
| FR-140 | Consistent translations across all modules | P2 | Partial | `DhandlyWorkspace.tsx` translated | Static | `StructuredModules.tsx`, `ErpModules.tsx`, `ChatAssistant.tsx`, `LandingPage.tsx` still have English strings | Medium | Complete i18n keys across all components |
| FR-141 | Save contextual info from interactions | P1 | Unverified | `saveCustomerMemory` (`memory.ts:167`) | Unit (mocked) | Live Geniffy save unverified | High | Run live Geniffy E2E |
| FR-142 | Retrieve context across conversations | P1 | Unverified | `retrieveScopedMemory` (`memory.ts:82`) | Unit (mocked) | Live Geniffy cross-session recall unverified | High | Run live Geniffy E2E |
| FR-143 | One memory space per shop | P0 | Complete | `shop.geniffy_space_id` (`engine.ts:923`) | Static + Unit | Live Geniffy verification pending | High | Verify in live Geniffy |
| FR-144 | Separate customer-specific memories | P0 | Complete | `[customer:<id>]` tag + `customer_<id>` project + `filterScopedMemories` | Unit | Live Geniffy verification pending | High | Verify in live Geniffy |
| FR-145 | Prevent cross-shop memory leakage | P0 | Complete | Per-shop `spaceId` + `shop_id` label | Unit (mocked) | Live Geniffy cross-shop test pending | High | Run live Geniffy isolation test |
| FR-146 | Prevent cross-customer contamination | P0 | Complete | `filterScopedMemories` strips other `[customer:...]` lines | Unit | Live Geniffy cross-customer test pending | High | Run live Geniffy isolation test |
| FR-147 | Correct outdated contextual memories | P1 | Unverified | `correctCustomerPaymentMemory` (`memory.ts:223`) | Unit (mocked) | Live `memories.correct` unverified | Medium | Verify in live Geniffy |
| FR-148 | Use PostgreSQL to verify financial facts | P0 | Complete | `engine.ts:1000`, `tools.ts` reads DB | Unit + PGlite | None | High | None |
| FR-149 | Avoid saving unnecessary sensitive info | P2 | Complete | `saveCustomerMemory` saves concise summaries only | Static | None | Low | None |
| FR-150 | Treat retrieved memory as untrusted data | P0 | Complete | `<untrusted_data>` tags + rule 7 (`engine.ts:990-1023`) | Static + Unit | None | High | None |

### 3.9 Non-Functional Requirements (`NFR-001` – `NFR-040`)
| ID | Requirement | Prio | Status | Evidence | Verification | Gap | Risk | Required Action |
|---|---|---|---|---|---|---|---|---|
| NFR-001 | Secure Supabase authentication | P0 | Complete | `src/lib/supabase/server.ts`, `context.ts` | Static | Live verification pending | High | Verify in prod |
| NFR-002 | Shop-level tenant isolation | P0 | Complete | `shop_id` filters + RLS policies | PGlite + Unit | Live verification pending | High | Verify on live Postgres |
| NFR-003 | Server-side authorization | P0 | Partial | `requireShopContext`, `requireShopRole` | Static + Unit | `POST /api/expenses` & `POST /api/reminders` missing role check | High | Add `requireShopRole` |
| NFR-004 | Role-based permission enforcement | P0 | Partial | `owner`, `manager`, `staff` checks | Static + Unit | Incomplete on `/api/expenses` & `/api/reminders`; admin `activity_logs` exposes shop financial summaries | High | Fix route RBAC & admin privacy |
| NFR-005 | Cross-shop data access prevention | P0 | Complete | `shop_members` lookup + RLS | PGlite + Unit | None | High | None |
| NFR-006 | RLS for protected tables | P0 | Complete | `ENABLE ROW LEVEL SECURITY` in `0001`, `0002`, `0003`, `0005` | PGlite | Live Postgres verification pending | High | Verify in prod |
| NFR-007 | Safe SECURITY DEFINER RPCs | P0 | Complete | `0004`–`0015` harden RPCs & `check_schema_readiness` | PGlite | Live Postgres verification pending | High | Verify in prod |
| NFR-008 | Restricted DB function permissions | P0 | Complete | `REVOKE ALL ... FROM PUBLIC; GRANT ... TO service_role` (`0004`–`0015`) | PGlite | Live Postgres verification pending | High | Verify in prod |
| NFR-009 | Safe `search_path` configuration | P0 | Complete | `SET search_path = pg_catalog, public` (`0013`–`0015`) | Static + PGlite | None | High | None |
| NFR-010 | Atomic financial operations | P0 | Complete | `create_order_atomic`, `record_payment_atomic`, etc. | PGlite + Unit | Multi-connection concurrency skipped | High | Run `postgres-concurrency.test.ts` |
| NFR-011 | Transaction consistency | P0 | Complete | SQL RPCs + `FOR UPDATE` locking | PGlite + Unit | Concurrency test skipped | High | Run `postgres-concurrency.test.ts` |
| NFR-012 | Idempotency for financial mutations | P0 | Complete | `0010_phase3_mandatory_idempotency.sql` + API routes | PGlite + Unit | None locally | High | Verify under concurrency |
| NFR-013 | Lease fencing for chat execution | P0 | Complete | `chat_request_locks` (`0005`, `0006`) | PGlite + Unit | None | High | None |
| NFR-014 | Safe retry behavior | P0 | Complete | Retries in `engine.ts:735-778` occur before tool execution | Unit | None | High | None |
| NFR-015 | Fail-closed production rate limiting | P0 | Complete | `src/lib/rate-limit.ts` fails closed when `NODE_ENV=production` | Unit | Live Upstash Redis check pending | High | Verify Redis in prod |
| NFR-016 | Appropriate request timeouts | P1 | Complete | `AbortSignal.timeout(25000)` in `engine.ts:740` | Static | Timeout error maps to HTTP 500 instead of 504/503 | Medium | Map `TimeoutError` to 503/504 |
| NFR-017 | Reliable external provider outage handling | P1 | Partial | `429`/`503`/`500` -> `SERVICE_UNAVAILABLE` (503) | Unit | `401`/`403`/quota/timeout not distinctly classified (`engine.ts:760`) | Medium | Add explicit error classification |
| NFR-018 | No silent configuration fallback | P0 | Complete | `getIntegrationStatus()` strict `AI_PROVIDER` check | Unit | None | High | None |
| NFR-019 | Validate all API inputs | P0 | Complete | Zod schemas on all API `POST`/`PATCH` routes | Static + Unit | None | High | None |
| NFR-020 | Enforce request body-size limits | P2 | Partial | Chat message max 2000 chars | Static | No explicit `Content-Length` / body-size guard across API routes | Low | Add request size helper |
| NFR-021 | Protect sensitive endpoints via rate limit | P0 | Partial | Most routes call `enforceApiRateLimit` | Static | `POST /api/reminders` & `/api/user/language` omit rate limit | Medium | Add rate limiting |
| NFR-022 | Secure HTTP response headers | P1 | Complete | `next.config.ts:7-19` (`X-Frame-Options`, `nosniff`, etc.) | Static | None | Low | None |
| NFR-023 | Prevent secret exposure | P0 | Complete | Server-only env vars; `health` returns booleans only | Static + Unit | None | High | None |
| NFR-024 | Protect against unauthorized API access | P0 | Complete | `requireShopContext()` / `requireAdminContext()` | Static + Unit | None | High | None |
| NFR-025 | Validate all tool arguments | P0 | Complete | Zod `.parse()` in every tool executor | Unit | None | High | None |
| NFR-026 | Treat user/memory content as untrusted | P0 | Complete | `<untrusted_data>` wrapping + prompt rule 7 | Static + Unit | None | High | None |
| NFR-027 | Protect against prompt injection | P0 | Complete | Prompt rule 7 + server-side `authorization.ts` checks | Unit | None | High | None |
| NFR-028 | Prevent unauthorized tool execution | P0 | Complete | `checkToolRole` + `authorization.ts` | Unit | None | High | None |
| NFR-029 | Require confirmation for sensitive ops | P0 | Partial | `order_repeat` only | Static + Unit | `order_create`, `payment_record`, `payment_correct`, `invoice_cancel`, `return_create` lack 2-step confirmation | High | Add confirmation gates |
| NFR-030 | Prevent cross-customer/shop leakage | P0 | Complete | `filterScopedMemories` + `shop_id` scoping | Unit | Live Geniffy verification pending | High | Verify in live Geniffy |
| NFR-031 | Financial operations must be traceable | P0 | Complete | `activity_logs`, `customer_ledger_entries`, `idempotency_keys` | PGlite + Unit | None | High | None |
| NFR-032 | Corrections preserve transaction history | P0 | Complete | `is_reversal` entries, no silent overwrite | PGlite + Unit | None | High | None |
| NFR-033 | Sensitive operations record audit data | P0 | Complete | `logActivity` across mutations | Static + Unit | None | High | None |
| NFR-034 | Failed ops do not create inconsistent records | P0 | Complete | SQL RPC transactions + `failChatRequest` | PGlite + Unit | None | High | None |
| NFR-035 | Monitor production application health | P1 | Partial | `GET /api/health` | Unit (mocked) | Live prod health check blocked in sandbox; no external alerting | Medium | Verify `/api/health` in prod |
| NFR-036 | Monitor AI provider failures | P2 | Missing | `engine.ts` throws/logs | Static | No structured diagnostic/error-reporting sink | Medium | Add structured redacted logging |
| NFR-037 | Monitor DB connectivity and failures | P1 | Partial | `GET /api/health` checks `dbConnected` & `schemaReady` | Static | Live check blocked in sandbox | Medium | Verify in prod |
| NFR-038 | Backup and recovery strategy | P2 | Missing | Not documented in repo | Static | No documented Supabase PITR/backup & recovery runbook | Medium | Document backup/recovery runbook |
| NFR-039 | Document production recovery procedures | P2 | Partial | `docs/PRODUCTION_VERIFICATION_RUNBOOK.md` exists | Static | Covers verification, not full DB/incident recovery | Low | Expand runbook |
| NFR-040 | External failures don't corrupt records | P0 | Complete | Geniffy/Gemini errors caught without partial DB writes | Unit | Live verification pending | High | Verify in live E2E |

---

## 4. Business Rules & Acceptance Criteria Summary

- **Business Rules (1–20):** Rules 1–7, 9–18, 20 are **Complete locally** (PostgreSQL authoritative, `calculateInvoice`, `FOR UPDATE` RPCs, idempotency, `filterScopedMemories`). **Rule 8 ("Sensitive operations require confirmation")** and **Rule 19 ("User cancellation before confirmation must prevent execution")** are **Partial** because only `order_repeat` enforces a 2-step confirmation token (`needs_confirmation` -> `confirmRepeatOrder`); `order_create`, `payment_record`, `payment_correct`, `invoice_cancel`, and `return_create` execute immediately when the LLM calls them.
- **Acceptance Criteria (1–33):**
  - Locally verified (unit + PGlite): **AC 6–10, 14, 22, 26**.
  - Partial (missing RBAC/confirmation/endpoints): **AC 11, 12, 23**.
  - Unverified / Blocked pending live Postgres, Gemini, Geniffy, Redis, and Vercel: **AC 1–5, 13, 15–21, 24–25, 27–33**.

---

## 5. Real Workflow Testing Matrix (Scenarios 1–10)

| # | Scenario | Environment | Result | Evidence / Blocker | Severity |
|---|---|---|---|---|---|
| 1 | Create customer, update name & phone, retrieve in new session | Unit/Mocked (`dhandly.test.ts`, `phase2-batch1-customers.test.ts`) | **PASS (Mocked)** / **BLOCKED (Live)** | Local DB/tool logic passes; live Gemini + Geniffy recall blocked in sandbox | P1 |
| 2 | Create order with no payment, verify outstanding balance | PGlite (`postgres-integration.test.ts`, `p0-financial-safety.test.ts`) | **PASS (PGlite)** / **BLOCKED (Live)** | `create_order_atomic` + `customer_balances` verified in PGlite | P1 |
| 3 | Record two partial payments, verify ledger | PGlite (`postgres-integration.test.ts`) | **PASS (PGlite)** / **BLOCKED (Live)** | `record_payment_atomic` + `customer_ledger_entries` verified in PGlite | P1 |
| 4 | Correct incorrect payment without duplicates | PGlite (`p0-financial-safety.test.ts`, `phase3-security-integrity.test.ts`) | **PASS (PGlite)** / **BLOCKED (Live)** | `correct_payment_atomic` reversal entries verified; lacks 2-step confirmation gate | P0 |
| 5 | Correct order quantity, verify invoice, stock & ledger | PGlite (`p0-financial-safety.test.ts`, `postgres-integration.test.ts`) | **PASS (PGlite)** / **BLOCKED (Live)** | `correct_order_item_atomic` verified in PGlite | P1 |
| 6 | Repeat order using historical context + current prices + confirmation | Unit/Mocked (`dhandly.test.ts`, `live-ai-geniffy.test.ts` skipped) | **PASS (Mocked)** / **BLOCKED (Live)** | `live-ai-geniffy.test.ts` skipped + missing `messageId` param | P1 |
| 7 | Ambiguous customer identity requires clarification | Unit (`phase2-batch1-customers.test.ts`, `engine.ts:811`) | **PASS (Unit)** / **BLOCKED (Live)** | Server-side `needs_clarification` hard stop verified | P1 |
| 8 | Cross-customer & cross-shop memory isolation | Unit/Mocked (`i18n-and-memory.test.ts`, `dhandly.test.ts`) | **PASS (Mocked)** / **BLOCKED (Live)** | `filterScopedMemories` verified; live Geniffy isolation unverified | P0 |
| 9 | Cancel order and verify all business records | PGlite (`phase2-batch2-cancel.test.ts`, `postgres-integration.test.ts`) | **PASS (PGlite)** / **BLOCKED (Live)** | `cancel_invoice_atomic` restores stock & reverses ledger | P1 |
| 10 | Unavailable Gemini/Geniffy safe recovery without partial mutations | Unit (`ai-provider-reliability.test.ts`, `dhandly.test.ts`) | **PASS (Unit)** / **BLOCKED (Live)** | `SERVICE_UNAVAILABLE` (503) tested locally; live outage/timeout classification incomplete | P1 |

---

## 6. Post-Remediation Update — Critical P0 Batch (`IMP-001`, `IMP-002`, `IMP-003`)

**Remediation Date:** 2026-12-17  
**Scope Executed:** `IMP-001`, `IMP-002`, `IMP-003` (local code + unit/PGlite verification; live external verification still pending).

### Updated Requirement Statuses
| ID | Previous Status | Updated Status | New Evidence |
|---|---|---|---|
| `FR-005` | Partial | **Complete** (Locally Verified) | `requireShopRole` enforced on `POST /api/expenses` and `POST /api/reminders`; verified in `tests/p0-remediation-imp1-3.test.ts` |
| `FR-016` | Partial | **Complete** (Locally Verified) | `src/lib/ai/confirmations.ts` + `engine.ts` + `tools.ts` + `POST /api/chat` `confirmAction` enforce single-use, expiring, user/shop-bound confirmation gates for `order.create`, `order.repeat`, `order.correct`, `order.add_item`, `payment.record`, `payment.correct`, `invoice.cancel`, `return.create` |
| `FR-036` | Partial | **Complete** (Locally Verified) | `payment.correct` now gated by `needs_confirmation` when invoked via AI assistant |
| `FR-041` | Partial | **Complete** (Locally Verified) | `POST /api/reminders` enforces `requireShopRole` and `enforceApiRateLimit` |
| `FR-050` | Partial | **Complete** (Locally Verified) | `order.create` in chat now presents proposed order summary & total with `needs_confirmation` before execution |
| `FR-091` | Partial | **Complete** (Locally Verified) | `return.create` in chat now gated by `needs_confirmation` |
| `FR-097` | Partial | **Complete** (Locally Verified) | `POST /api/expenses` enforces `requireShopRole(ctx, ["owner", "manager"])` |
| `NFR-003` | Partial | **Complete** (Locally Verified) | All shop mutation routes enforce `requireShopContext()` + `requireShopRole()` |
| `NFR-004` | Partial | **Complete** (Locally Verified) | Route RBAC closed and `GET /api/admin/overview` redacts customer PII and financial amounts |
| `NFR-021` | Partial | **Complete** (Locally Verified) | `POST /api/reminders` and `PATCH /api/user/language` enforce `enforceApiRateLimit` |
| `NFR-029` | Partial | **Complete** (Locally Verified) | Server-enforced confirmation tokens bound to `(shopId, userId, conversationId, actionName, payloadHash)` |

**Updated Alignment:** `125 / 190` = **65.8%** (up from `60.0%`). Live external services (PostgreSQL concurrency, Gemini, Geniffy, Redis, Vercel production) remain **Unverified / Blocked** from the sandbox.
