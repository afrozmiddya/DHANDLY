# DHANDLY

**Tell it what happened. It handles the business.**

DHANDLY is an AI-powered, chat-first Business Operating System and Digital Khata built for neighbourhood retailers, wholesalers, and distributors (**Buildathon 2026 — Problem Statement 02: Digital Khata for Neighbourhood Retail**).

- **Live Application:** https://dhandly.vercel.app/
- **GitHub Repository:** https://github.com/afrozmiddya/DHANDLY.git
- **Presentation Deck:** [docs/slides.pdf](docs/slides.pdf)
- **Architecture Diagram:** [docs/architecture.png](docs/architecture.png)
- **Demo Recording Package:** [docs/DEMO_RECORDING_PACKAGE.md](docs/DEMO_RECORDING_PACKAGE.md)

---

## 1. Product Overview

Instead of navigating endless ERP forms, shop owners operate their daily business through natural-language chat:

- *"Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500."*
- *"Rahul wants the same order as last time, plus 2 kg atta."*
- *"Show all customers with pending payments."*
- *"Show today's deliveries and collections."*

**Core Principle:** Chat is the primary control centre. Structured modules (Customers, Products, Orders, Invoices, Digital Khata, Inventory, Expenses, Daily Ops, Reports, Settings) provide full visibility, filtering, and control over the underlying PostgreSQL records.

---

## 2. Architecture & Data Integrity

- **PostgreSQL (Supabase) is the authoritative ledger.** All prices, stock levels, invoices, payments, and customer outstanding balances are computed from PostgreSQL (`customer_balances_v` view and transactional `create_order_tx` RPC), never from LLM output or memory alone.
- **Geniffy is the persistent contextual memory layer.** Geniffy remembers customer order history, preferences, and payment context across separate sessions, and updates/corrects memories when payments arrive.
- **Controlled AI Action Engine:** The LLM never executes arbitrary SQL. Every business operation runs through Zod-validated server-side tools (`customer.search`, `customer.create`, `product.search`, `product.create`, `product.update`, `order.create`, `order.repeat`, `payment.record`, `expense.create`, `inventory.get`, `report.dues`, `report.sales`, `report.daily_deliveries`, `report.daily_collections`, `reminder.draft`) with idempotency keys and audit logging (`activity_logs`).
- **Multi-Tenant Shop Isolation:** Every tenant-owned table includes `shop_id` with Supabase Row Level Security (`public.is_shop_member(shop_id)`) and server-side `requireShopContext()` enforcement.

---

## 3. Geniffy Integration & Memory Isolation

1. **One Memory Space per Shop:** Each shop has a dedicated Geniffy space (`shop_<shop_id>`).
2. **Customer-Level Scoping:**
   - Every customer memory written via `space.memories.add(...)` carries `labels: { project: "customer_<customerId>", shop_id, customer_id, entity_type }` and a `[customer:<customerId>]` tag.
   - Before drafting repeat orders or answering customer-specific queries, `retrieveScopedMemory()` calls `space.briefing({ project: "customer_<customerId>", cue })` and applies `filterScopedMemories()` on the server so another customer's memories are never injected into the prompt.
3. **Memory Correction:** When payments are recorded, `correctCustomerPaymentMemory()` locates outdated balance/payment memories via `space.memories.list()` and calls `space.memories.correct(memoryId, updatedStatement)` so stale dues do not persist.

---

## 4. Technology Stack

- **Framework:** Next.js 15 App Router, React 19, TypeScript
- **Styling:** Tailwind CSS v4
- **Database & Auth:** Supabase PostgreSQL, Supabase Auth, Row Level Security
- **Persistent Memory:** Official `geniffy` TypeScript SDK (`geniffy`)
- **AI Layer:** Vercel AI SDK (`ai`) with `@ai-sdk/google` (Gemini) / `@ai-sdk/openai` + Zod validation
- **Testing:** Vitest

---

## 5. Database Structure

Defined in [0001_dhandly_schema.sql](supabase/migrations/0001_dhandly_schema.sql) and seeded with synthetic demo data in [seed.sql](supabase/seed.sql):

- `shops`, `shop_members`, `business_settings`
- `customers`, `categories`, `products`
- `orders`, `order_items`, `invoices`, `invoice_items`, `payments`
- `stock_movements` (immutable inventory ledger), `expenses`, `reminders`
- `conversations`, `chat_messages`, `activity_logs`, `idempotency_keys`, `geniffy_memory_refs`
- `customer_balances_v` (authoritative outstanding balance view)
- `create_order_tx` (atomic PostgreSQL RPC for order + invoice + stock deduction + payment)

---

## 6. Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GENIFFY_API_KEY`
   - `GEMINI_API_KEY` (or `OPENAI_API_KEY` with `AI_PROVIDER=openai`)
   - *(Optional for offline UI evaluation without external credentials)* `DHANDLY_ALLOW_LOCAL_DEMO=true`
3. Apply `supabase/migrations/0001_dhandly_schema.sql` and `supabase/seed.sql` to your Supabase project.
4. Start the development server:
   ```bash
   npm run dev
   ```

---

## 7. Testing & Verification

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

---

## 8. Demo Workflow (Synthetic Data)

1. **Initial Seed State:** Priya Sen has a synthetic order of 5 kg Basmati Rice (₹400) + 1 kg Sugar (₹50) + 2 kg Atta (₹90) = ₹540 billed, ₹90 paid → **₹450 outstanding** (computed dynamically from PostgreSQL).
2. **First Interaction:** *"Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500."* → Creates/resolves Rahul, checks stock, creates order & invoice, records ₹500 payment, deducts stock via `stock_movements`, and saves scoped memory to Geniffy.
3. **Separate Session:** *"Rahul wants the same order as last time, plus 2 kg atta."* → Retrieves Rahul's scoped Geniffy context + last PostgreSQL order, reconstructs the draft at current prices, requests confirmation, and places the repeat order.
4. **Daily Ops:** View today's pending deliveries, collection list, and draft payment reminders.

---

## 9. Known Limitations

- Requires valid `SUPABASE_*`, `GENIFFY_API_KEY`, and `GEMINI_API_KEY` (or `OPENAI_API_KEY`) environment variables for live cloud persistence, memory, and LLM tool calling.
- Voice input, WhatsApp Business API webhooks, and multi-branch management are planned for the post-Buildathon SaaS expansion phase.

---

## 9. Key Geniffy & AI Source Files

- **Geniffy Scoped Memory Engine:** [`src/lib/geniffy/memory.ts`](src/lib/geniffy/memory.ts) (`retrieveScopedMemory`, `saveCustomerMemory`, `correctCustomerPaymentMemory`, `filterScopedMemories`)
- **AI Orchestration & Pre-Action Retrieval:** [`src/lib/ai/engine.ts`](src/lib/ai/engine.ts)
- **Zod-Validated Business Tools:** [`src/lib/ai/tools.ts`](src/lib/ai/tools.ts) (`order.repeat`, `reminder.draft`, `report.daily_deliveries`, `report.daily_collections`)

---

## 10. Pre-Existing Work Disclosure & Known Limitations

- **Pre-Existing Work:** DHANDLY's initial Next.js application, Supabase schema, and core ERP modules existed prior to the Buildathon 2026 event period. During the event period, the team hardened financial RPCs, idempotency, RBAC, and Geniffy shop-scoped / customer-separated memory integration.
- **Known Limitations / Unverified Production Checks:**
  - Live `https://dhandly.vercel.app/` health, production Supabase migrations (`0013`–`0015`), and live Geniffy/Gemini/Upstash connectivity require live credentials and network access.
  - Multi-connection PostgreSQL concurrency tests (`tests/postgres-concurrency.test.ts`, 17 tests) require `TEST_DATABASE_URL` and are skipped locally without a live PostgreSQL instance.
  - Live AI + Geniffy end-to-end tests (`tests/live-ai-geniffy.test.ts`, 2 tests) require `LIVE_VERIFY=true`.
