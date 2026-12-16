# DHANDLY — Product Requirements Document (PRD)

**Product:** DHANDLY — AI-Powered Digital Khata & Business Operating System  
**Target Domain:** Neighbourhood Retail, Kirana Shops, Wholesalers (Buildathon 2026 — PS-02)  
**Repository:** https://github.com/afrozmiddya/DHANDLY.git  
**Live Application:** https://dhandly.vercel.app/  
**Last Updated:** 2026-12-16

---

## 1. Executive Summary & Problem Statement

Neighbourhood retailers frequently manage daily operations through fragmented WhatsApp messages, handwritten credit registers (*khatas*), informal payment promises, and manual arithmetic. This causes:
- Lost or inaccurate customer credit (*udhaar*) balances.
- Missed payment collections and forgotten repeat-order preferences.
- Disconnected inventory, order, and invoice tracking.

**DHANDLY** solves this with a chat-first AI Business Operating System backed by an authoritative PostgreSQL ledger and persistent contextual memory via Geniffy.

---

## 2. Core Architectural Principles (Non-Negotiable)

1. **Geniffy remembers context** (customer preferences, conversational continuity, payment promises).
2. **PostgreSQL remembers facts** (authoritative customer balances, prices, stock, orders, invoices, payments).
3. **AI interprets requests** (natural-language understanding and Zod-validated tool calling).
4. **Transaction functions enforce business rules** (atomic `SECURITY DEFINER` RPCs with idempotency keys and RBAC).

AI must **never** invent customer balances, product prices, stock quantities, historical orders, payment records, or invoice totals.

---

## 3. User Personas & Roles (RBAC)

- **Shop Owner (`owner`):** Full access to shop settings, customers, products, orders, invoices, payments, returns, suppliers, purchases, expenses, and AI assistant.
- **Manager (`manager`):** Operational access to daily sales, inventory, orders, payments, and reporting.
- **Staff (`staff`):** Frontline order capture, customer lookup, and daily delivery/collection workflows within authorized permissions.
- **Platform Admin:** Multi-shop health and administrative overview (`/admin`).

---

## 4. Functional Requirements

### 4.1 Conversational AI Assistant (`/app`, `/api/chat`)
- Execute business workflows through natural language using Zod-validated tools (`customer.*`, `product.*`, `order.*`, `payment.*`, `expense.*`, `inventory.*`, `report.*`, `reminder.draft`).
- **Pre-Action Memory Retrieval:** Retrieve scoped Geniffy memory (`retrieveScopedMemory()`) before AI interpretation and tool execution.
- **Confirmation Gate:** Require explicit user confirmation before executing sensitive/irreversible mutations (e.g., repeat orders, cancellations).
- **Idempotency & Lease Fencing:** Protect chat requests via `claimChatRequest`, `completeChatRequest`, and message-scoped idempotency keys so retries never duplicate financial transactions.

### 4.2 Geniffy Memory Architecture (1 Space per Shop)
- **One Memory Space per Shop:** Each shop uses a dedicated `shop.geniffy_space_id`.
- **Customer-Level Separation:** Memories are tagged with `[customer:<id>]` and `labels.project = customer_<id>`; `filterScopedMemories()` strips other customers' tags (and strips all customer tags when `targetCustomerId` is unset).
- **Lifecycle:** Save (`memories.add()`) → End Session → New Session → Retrieve (`briefing()` / `context()`) → Correct (`memories.correct()` on payment updates).

### 4.3 Core PS-02 Digital Khata Workflows
- **Customer Management & Dues:** Create/search/update customers; view exact outstanding balances from `customer_balances_v`.
- **Repeat-Order Understanding:** Support *"Same as last time, plus 2 kg atta"* by retrieving Geniffy context, fetching the authoritative last order from PostgreSQL (`listOrders`), validating current DB prices and stock (`listProducts`), and presenting a draft for confirmation.
- **Payments & Corrections:** Record full/partial payments and payment corrections transactionally without creating duplicate payments.
- **Payment Reminder Drafts:** Generate customer-specific reminder drafts grounded in PostgreSQL balances without sending externally without authorization.
- **Daily Operations Lists:** Provide DB-backed **Daily Delivery List** and **Daily Payment Collection List**.
- **ERP Modules:** Invoices (with PDF export), Returns, Suppliers & Purchases, Inventory/Stock Adjustments, Expenses, and Reports.

### 4.4 Multilingual Support (`en`, `bn`, `hi`)
- **Languages:** English (`en`), Bengali (`bn` — বাংলা), Hindi (`hi` — हिन्दी).
- **User-Specific Persistence:** Persisted per `(shop_id, user_id)` in `shop_members.preferred_language` (`GET`/`PATCH /api/user/language`, migration `0016`) with `localStorage` cache and `dhandly_lang` cookie.
- **AI Language Handling:** Pass user's selected language into `runBusinessAssistantTurn` so the assistant understands English, Bengali, Hindi, and mixed-language inputs and responds in the user's preferred language.
- **Locale-Aware Formatting:** Format INR currency, numbers, and dates for `en-IN`, `bn-IN`, and `hi-IN` without altering stored database values.

---

## 5. Non-Functional Requirements

- **Security & Tenant Isolation:** Supabase Auth + Row Level Security (`public.is_shop_member(shop_id)`) + server-side `requireShopContext()` + `SECURITY DEFINER` RPCs with `pg_catalog` search paths and no-overload enforcement.
- **Rate Limiting:** Fail-closed distributed rate limiting via Upstash Redis in production (`src/lib/rate-limit.ts`).
- **AI Provider Reliability:**
  - Strict provider selection (`AI_PROVIDER=google` or `AI_PROVIDER=openai`) with no silent fallback when explicitly configured.
  - Request timeouts (`AbortSignal.timeout(25000)`), bounded retries with `Retry-After` + jittered exponential backoff for transient `429`/`503`/`500`, and `SERVICE_UNAVAILABLE` (HTTP `503`) normalization.
- **Security Headers:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.

---

## 6. Known Limitations & Roadmap

### Current Accepted Limitations
1. **PDF Unicode Fonts:** `src/lib/pdf/invoice-pdf.ts` currently uses `StandardFonts.Helvetica`; Bengali/Hindi PDF rendering requires installing `@pdf-lib/fontkit` and Noto Sans Bengali/Devanagari `.ttf` fonts.
2. **Secondary UI Screen Strings:** Core workspace navigation, language switcher, and i18n dictionaries are implemented, while secondary module tables/forms still contain English strings.
3. **Live External Verification:** Live Gemini/Geniffy (`LIVE_VERIFY=true`), multi-connection PostgreSQL concurrency (`TEST_DATABASE_URL`), and production migration `0016` require execution/approval in a network-enabled environment.

### Post-Buildathon Roadmap
- Complete module-by-module Bengali/Hindi UI extraction and Unicode PDF invoice rendering.
- Bengali/Hindi voice-note order capture.
- Structured per-customer purchase history analytics in PostgreSQL.
