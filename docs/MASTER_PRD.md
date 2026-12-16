# DHANDLY — Master Product Requirements Document (Master PRD)

**Product:** DHANDLY — AI-Powered Digital Khata & Business Operating System  
**Category:** AI-Powered Business Operating System  
**Primary Market:** Neighbourhood retailers, kirana shops, and small wholesalers  
**Buildathon:** Buildathon 2026 — Problem Statement PS-02: Digital Khata for Neighbourhood Retail  
**Repository:** https://github.com/afrozmiddya/DHANDLY.git  
**Live Application:** https://dhandly.vercel.app/  
**Version:** 2.0 (Master — Synthesized from Codebase-Verified PRD + Functional Spec PRD)  
**Date:** 2026-12-16

---

## 1. PRD Comparison Summary
- **Codebase-Verified PRD (`docs/PRD.md`)** contributed exact implemented routes, migrations (`0001`–`0016`), Geniffy isolation functions, `SERVICE_UNAVAILABLE` (503) & timeout hardening, strict `AI_PROVIDER` validation, and verified local test counts (`87 passed | 19 skipped`).
- **Functional Spec PRD (ChatGPT)** contributed formal numbered requirements (`FR-001`–`FR-093`, `NFR-001`–`NFR-014`), measurable acceptance targets, multi-turn & ambiguity rules, conversational QA scenarios (A–I), out-of-scope boundaries, and 16-point release acceptance criteria.
- **Master PRD (`docs/MASTER_PRD.md`)** unifies both into one single source of truth grounded in the actual DHANDLY repository.

---

## 2. Product Overview & Problem Statement

Neighbourhood retailers frequently manage business through paper notebooks (*khatas*), manual calculations, WhatsApp messages, and personal memory—causing lost credit balances, missed collections, forgotten repeat orders, and disconnected stock tracking.

**DHANDLY** is a chat-first AI Business Operating System that turns everyday shop conversations into organized orders, payments, customer memory, and operational lists.

**Core Architectural Principle (Non-Negotiable):**
> **Geniffy remembers context. PostgreSQL remembers facts. AI interprets requests. Transaction functions enforce business rules.**

---

## 3. Target Users & Roles (RBAC)
- **Shop Owner (`owner`):** Full access to shop settings, customers, products, orders, invoices, payments, returns, suppliers, purchases, expenses, and AI assistant.
- **Manager (`manager`):** Operational access to sales, inventory, orders, payments, and reporting.
- **Staff (`staff`):** Frontline order capture, customer lookup, and daily delivery/collection workflows within authorized permissions.
- **Platform Admin:** Multi-shop health and administrative overview (`/admin`).

---

## 4. Core Product Architecture

1. **Conversational AI Engine (`src/lib/ai/engine.ts`, `/api/chat`):**
   - Interprets natural-language requests (`en`, `bn`, `hi`, and mixed-language inputs) and invokes Zod-validated tools (`src/lib/ai/tools.ts`).
   - Enforces `AbortSignal.timeout(25000)`, `Retry-After` + jittered exponential backoff on `429`/`503`/`500`, and `SERVICE_UNAVAILABLE` (HTTP 503) normalization.
   - Strict `AI_PROVIDER` selection (`google` or `openai`) in `src/lib/env.ts` with no silent fallback.
2. **Geniffy Memory Layer (`src/lib/geniffy/memory.ts`):**
   - **One memory space per shop** (`shop.geniffy_space_id`).
   - **Customer-level separation:** `project: customer_${customerId}` labels, `[customer:${customerId}]` tags, and `filterScopedMemories()` before AI prompt construction.
   - **Lifecycle:** `memories.add()` → End Session → New Session → `briefing()`/`context()` before action → `memories.correct()` on payment updates.
3. **Authoritative PostgreSQL Database (`supabase/migrations/0001`–`0016`):**
   - Source of truth for customers, `customer_balances_v`, orders, invoices, payments, stock, suppliers, purchases, expenses, and `shop_members.preferred_language`.
4. **Business Transaction Layer:**
   - Atomic `SECURITY DEFINER` RPCs with `pg_catalog` search paths, `PUBLIC` ACL hardening, no-overload enforcement, lease fencing (`chat_request_locks`), and mandatory idempotency keys.
5. **Application Interface (`src/components/`):**
   - Chat-first AI Assistant (`ChatAssistant.tsx`), Workspace (`DhandlyWorkspace.tsx`), and structured ERP modules (`StructuredModules.tsx`, `ErpModules.tsx`).

---

## 5. Functional Requirements Summary (`FR-001` – `FR-093`)

- **Authentication & Shop Isolation (`FR-001`–`FR-007`):** Supabase Auth, RLS (`is_shop_member(shop_id)`), server-side `requireShopContext()`, cross-shop rejection.
- **Customer Management (`FR-008`–`FR-016`):** Conversational create/update/search, phone & address storage, ambiguity clarification, customer-scoped context.
- **Order Management (`FR-017`–`FR-028`):** Multi-item conversational orders, DB price/stock lookup, pre-execution confirmation summary, quantity corrections, item add/remove, cancellations, duplicate prevention.
- **Payment & Digital Khata (`FR-029`–`FR-040`):** Full/partial payments, auditable payment corrections/reversals, customer ledger, dues list, payment reminder drafts (never auto-sent without authorization).
- **Inventory, Purchases & Suppliers (`FR-041`–`FR-060`):** Product stock tracking, low-stock alerts, supplier records, purchases, purchase returns, and supplier balances.
- **Dashboard & Daily Ops (`FR-061`–`FR-069`):** PostgreSQL-backed KPIs, Daily Delivery List, and Daily Payment Collection List.
- **Conversational Memory (`FR-070`–`FR-077`):** Cross-session recall and repeat-order reconstruction (*"Same as last week, plus 2 kg atta"*) combining Geniffy context with PostgreSQL order history and current prices/stock.
- **Multilingual Support (`FR-078`–`FR-085`):** English (`en`), Bengali (`bn`), Hindi (`hi`) dictionaries (`src/lib/i18n/translations.ts`), user-specific persistence (`GET`/`PATCH /api/user/language`), locale-aware formatting (`src/lib/i18n/format.ts`), and AI response language control.
- **Invoices & Reports (`FR-086`–`FR-093`):** Order invoices, ledger/sales/dues reports, and PDF export (`pdf-lib`; Unicode Bengali/Hindi PDFs require `@pdf-lib/fontkit` + Noto Sans fonts).

---

## 6. Mandatory Business Rules & Non-Functional Requirements (`NFR-001` – `NFR-014`)
1. PostgreSQL is the financial source of truth; AI never invents prices, payments, stock, or balances.
2. Unconfirmed financial actions must never execute; duplicate transactions must be prevented via idempotency keys.
3. Fail-closed Upstash Redis rate limiting in production (`src/lib/rate-limit.ts`).
4. Security headers (`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) and zero secret exposure.
5. Malicious prompt-injection defense (`<untrusted_data>` isolation in `src/lib/ai/engine.ts`).

---

## 7. Current Verified Status & Release Roadmap

| Area | Current Status |
|---|---|
| TypeScript, ESLint, Production Build (`27/27` pages) | **VERIFIED** (Exit code 0) |
| Unit, Mocked AI/Geniffy & PGlite DB Integration (`0001`–`0015`) | **VERIFIED** (`13/15` files, `87 passed`, `19 skipped`) |
| `AI_PROVIDER` Strictness & `SERVICE_UNAVAILABLE` (503) Mapping | **VERIFIED** (Local tests) |
| Live Gemini / Geniffy (`LIVE_VERIFY=true`) & Browser E2E | **BLOCKED** (Sandbox network restriction; production Gemini 503 overload) |
| Multi-Connection PostgreSQL Concurrency (`TEST_DATABASE_URL`) | **NEEDS LIVE VERIFICATION** (`17` tests skipped locally) |
| Production Migrations `0013`–`0016` & Vercel Deployment | **UNVERIFIED / PENDING APPROVAL** |
| Bengali/Hindi PDF Unicode Rendering (`@pdf-lib/fontkit`) | **BLOCKED** (Requires `npm install @pdf-lib/fontkit` outside sandbox) |

---

## 8. Out of Scope (Initial Release) & Future Enhancements
- **Out of Scope:** Full accounting ERP replacement, automated banking integrations, autonomous financial transfers, blockchain ledgers.
- **Future Enhancements:** Structured per-customer purchase-history analytics in PostgreSQL, Bengali/Hindi voice-note order capture, complete secondary-screen translations, and automated scheduled reminders.

---

## 9. Final Product Acceptance Criteria
DHANDLY is production-ready only when all 16 criteria are satisfied: live auth, real AI chat customer/order/payment/correction workflows, accurate PostgreSQL balances, zero duplicates, live cross-session Geniffy recall with shop/customer isolation, passing PostgreSQL concurrency tests, verified production migrations (`0001`–`0016`), and verified deployment SHA with passing post-deployment smoke tests.
