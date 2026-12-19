<p align="center">
  <img src="https://www.buildathon.studio1hq.com/brand-kit/readme-banner.jpg" alt="Buildathon 2026 by Studio1" width="100%" />
</p>

<h1 align="center">DHANDLY</h1>

<p align="center">A chat-first digital khata for neighbourhood retailers and wholesalers.<br/>Built by <strong>Techy High</strong> · Afroz Middya &amp; Adrib Das</p>

<p align="center"><strong>Tell it what happened. It handles the business.</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/Buildathon-2026-2f8cff?style=flat-square" alt="Buildathon 2026" />
  <img src="https://img.shields.io/badge/Problem%20statement-PS--02-f26a1b?style=flat-square" alt="Problem statement PS-02" />
  <img src="https://img.shields.io/badge/Memory-Geniffy-17b26a?style=flat-square" alt="Built with Geniffy" />
</p>

<p align="center">
  <a href="#demo">Demo</a> ·
  <a href="#the-problem">Problem</a> ·
  <a href="#how-geniffy-is-used">Geniffy</a> ·
  <a href="#how-it-works">Architecture</a> ·
  <a href="#project-structure">Code</a> ·
  <a href="#run-it-locally">Run it</a> ·
  <a href="#team">Team</a>
</p>

---

## Demo

| Resource | Open |
| --- | --- |
| Live application | [DHANDLY](https://dhandly.vercel.app/) · [Shop workspace](https://dhandly.vercel.app/app) |
| Video overview (7:34) | [Anatomy of an AI Transaction — DHANDLY architecture overview](https://drive.google.com/file/d/1NBEEhfQcQmL_y5DmHxlrT1WGc4WOMa3e/view?usp=sharing) |
| Presentation | [Techy High’s seven-slide deck (PDF)](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/slides.pdf) |
| Buildathon 2026 | [PS-02 · Digital Khata for Neighbourhood Retail](https://www.buildathon.studio1hq.com/problem-statements) |

## The problem

A customer places an order by message, pays part of the bill at the counter and asks for the same items next week. The shopkeeper has to find the original message, check the paper khata and count stock. One missed entry changes what the shop thinks it can sell or collect.

## What we built

DHANDLY lets shopkeepers record sales, payments and expenses in English, Bengali or Hindi. They can review the resulting orders, invoices, stock movements and customer balances in the same workspace.

> “Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500.”

At the [sample prices](https://github.com/afrozmiddya/DHANDLY/blob/main/supabase/seed.sql), rice costs ₹80/kg and sugar costs ₹50/kg. That makes a ₹500 invoice, paid in full. In a new conversation, the shopkeeper can ask for a change without typing out the original basket.

> “Rahul wants the same order as last time, plus 2 kg atta.”

The new draft includes the original items and ₹90 of atta at ₹45/kg. If prices are unchanged, the total is **₹590**. The ₹500 payment belongs to the first invoice.

## How Geniffy is used

| Step | What happens | Implementation |
| --- | --- | --- |
| Save | After a successful chat order, DHANDLY attempts to save customer context in the shop’s Geniffy space. | [Order tools](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/ai/tools.ts) |
| Return | A new conversation starts with a fresh chat history. DHANDLY resolves the shop and customer for the request. | [Chat route](https://github.com/afrozmiddya/DHANDLY/blob/main/src/app/api/chat/route.ts) |
| Retrieve | The server requests a customer briefing, falls back to context lookup when available and filters results by customer tag. | [Geniffy integration](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/geniffy/memory.ts) |
| Continue | The repeat tool reads the previous order from PostgreSQL, checks current products and prepares a draft. Payment updates can correct matching memories. | [AI engine](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/ai/engine.ts) · [Repeat-order tests](https://github.com/afrozmiddya/DHANDLY/blob/main/tests/chat-recovery.test.ts) |

Each shop uses its own memory space. Customer labels and tags narrow the context within that space. Use synthetic or consented data for demos. A self-service memory deletion flow is not documented here.

### Repeat order in a new conversation

```mermaid
sequenceDiagram
    actor S as Shopkeeper
    participant D as DHANDLY
    participant G as Geniffy
    participant P as PostgreSQL
    S->>D: Same as last time, plus 2 kg atta
    D->>G: Request scoped customer context
    G-->>D: Matching context if available
    D->>P: Read prior order, prices and stock
    P-->>D: Line items and current availability
    D-->>S: Show itemised draft and total
    S->>D: Confirm the draft
    D->>P: Recheck the reviewed order and products
    alt Details changed or stock insufficient
        D-->>S: Stop and explain what changed
    else Checks pass
        D->>P: Commit order, invoice and stock movements
        P-->>D: Saved transaction
        D->>G: Save updated customer context
        D-->>S: Return order details
    end
```

## Impact

The repeat order above reuses two product lines. The shopkeeper only needs to describe the change and review the draft. For collections, the seeded example shows **₹450 due** for Priya Sen after a ₹90 payment on a ₹540 invoice. Daily Ops brings deliveries, collections and reminder drafts into one view. These are worked examples. We have not measured time savings in a retail pilot.

## How it works

```mermaid
flowchart TD
    UI["Next.js shop workspace"] --> API["Chat API · shop access and rate limits"]
    API --> AI["AI engine · Gemini or OpenAI"]
    G["Geniffy · customer context"] -->|Scoped recall| AI
    AI --> T["Server tools · validate inputs and permissions"]
    T -->|Read records| DB[("Supabase PostgreSQL")]
    T -->|Sensitive change| C{"Draft confirmed?"}
    C -->|No| W["Wait for review"]
    C -->|Yes| TX["Recheck details and execute transaction"]
    TX --> DB
    DB --> R["Ledger, stock, invoices and reports"]
    TX -.->|After a successful order| G
```

Geniffy supplies context. PostgreSQL determines order items, prices, stock and balances. The server checks [authorization](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/ai/authorization.ts) and compares [confirmation data](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/ai/confirmations.ts) against the stored request. A repeat order is tied to the reviewed order and product details. If those details change, the shopkeeper must review a fresh draft.

## Project structure

| Path | What lives here |
| --- | --- |
| `src/app/` | Landing page, login, shop workspace, admin console and 26 API route files |
| `src/components/` | Seven React components including the chat assistant and business modules |
| `src/lib/` | AI, auth, database, finance, Geniffy, translations, PDFs, reports, Supabase clients and shared utilities |
| `supabase/` | 17 numbered migrations and synthetic seed data |
| `public/` | Brand assets, three Noto Sans fonts and their licence |
| `scripts/` · `.github/workflows/` | Demo account provisioning, migration checks and CI |
| `tests/` | 18 test files covering business logic, PDFs, language support and integrations |
| `docs/` · [PRD.md](https://github.com/afrozmiddya/DHANDLY/blob/main/PRD.md) | Presentation, architecture, requirements, test reports and operational guides |

<details>
<summary>Expand the complete repository tree (150 tracked files)</summary>

```text
DHANDLY/
├── .github/
│   └── workflows/
│       └── postgres-integration.yml
├── docs/
│   ├── AI_PROVIDER_RELIABILITY_REPORT.md
│   ├── BACKUP_AND_RECOVERY_RUNBOOK.md
│   ├── DEMO_BLOCKERS_AND_FIXES.md
│   ├── DEMO_EXECUTION_GUIDE.md
│   ├── DEMO_RECORDING_PACKAGE.md
│   ├── FINAL_RELEASE_ACCEPTANCE_REPORT.md
│   ├── FINAL_RELEASE_READINESS_REPORT.md
│   ├── KNOWN_LIMITATIONS.md
│   ├── LIVE_ACCEPTANCE_CHECKLIST.md
│   ├── LIVE_PRODUCTION_VERIFICATION.md
│   ├── LOCAL_LANGUAGE_AND_CUSTOMER_MEMORY_AUDIT.md
│   ├── MASTER_PRD.md
│   ├── MASTER_PRD_ALIGNMENT_AUDIT.md
│   ├── MASTER_PRD_IMPLEMENTATION_PLAN.md
│   ├── MENTOR_DEMO_VERIFICATION.md
│   ├── PHASE_2_CLOSURE_REPORT.md
│   ├── PHASE_3_CUSTOMER_MEMORY_HARDENING_REPORT.md
│   ├── PHASE_4_LIVE_INTEGRATION_REPORT.md
│   ├── PHASE_5_RELEASE_PREPARATION_REPORT.md
│   ├── PHASE_6_PRODUCT_ACCEPTANCE_REPORT.md
│   ├── PHASE_8_FINAL_VERIFICATION_REPORT.md
│   ├── PRD.md
│   ├── PRODUCTION_DEPLOYMENT_MISMATCH_AUDIT.md
│   ├── PRODUCTION_VERIFICATION_RUNBOOK.md
│   ├── REAL_WORLD_CHAT_STRESS_TEST_REPORT.md
│   ├── RELEASE_CHECKLIST.md
│   ├── architecture.png
│   └── slides.pdf
├── public/
│   ├── brand/
│   │   ├── icon-mark.svg
│   │   ├── icon-tile.svg
│   │   ├── logo-dark.svg
│   │   └── logo-horizontal.svg
│   └── fonts/
│       ├── NotoSans-Regular.ttf
│       ├── NotoSansBengali-Regular.ttf
│       ├── NotoSansDevanagari-Regular.ttf
│       └── OFL.txt
├── scripts/
│   ├── provision-demo-accounts.mjs
│   └── verify-ci-migrations.mjs
├── src/
│   ├── app/
│   │   ├── admin/
│   │   │   └── page.tsx
│   │   ├── api/
│   │   │   ├── admin/
│   │   │   │   ├── overview/
│   │   │   │   │   └── route.ts
│   │   │   │   ├── shops/
│   │   │   │   │   └── route.ts
│   │   │   │   └── users/
│   │   │   │       └── route.ts
│   │   │   ├── auth/
│   │   │   │   └── logout/
│   │   │   │       └── route.ts
│   │   │   ├── chat/
│   │   │   │   └── route.ts
│   │   │   ├── customers/
│   │   │   │   ├── [id]/
│   │   │   │   │   ├── pdf/
│   │   │   │   │   │   └── route.ts
│   │   │   │   │   └── route.ts
│   │   │   │   └── route.ts
│   │   │   ├── dashboard/
│   │   │   │   └── route.ts
│   │   │   ├── expenses/
│   │   │   │   └── route.ts
│   │   │   ├── health/
│   │   │   │   └── route.ts
│   │   │   ├── inventory/
│   │   │   │   └── route.ts
│   │   │   ├── invoices/
│   │   │   │   ├── [id]/
│   │   │   │   │   ├── pdf/
│   │   │   │   │   │   └── route.ts
│   │   │   │   │   └── route.ts
│   │   │   │   └── route.ts
│   │   │   ├── members/
│   │   │   │   └── route.ts
│   │   │   ├── orders/
│   │   │   │   └── route.ts
│   │   │   ├── payments/
│   │   │   │   └── route.ts
│   │   │   ├── products/
│   │   │   │   └── route.ts
│   │   │   ├── purchases/
│   │   │   │   └── route.ts
│   │   │   ├── reminders/
│   │   │   │   └── route.ts
│   │   │   ├── reports/
│   │   │   │   └── pdf/
│   │   │   │       └── route.ts
│   │   │   ├── returns/
│   │   │   │   └── route.ts
│   │   │   ├── settings/
│   │   │   │   └── route.ts
│   │   │   ├── suppliers/
│   │   │   │   └── route.ts
│   │   │   └── user/
│   │   │       └── language/
│   │   │           └── route.ts
│   │   ├── app/
│   │   │   └── page.tsx
│   │   ├── login/
│   │   │   └── page.tsx
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── AdminConsole.tsx
│   │   ├── ChatAssistant.tsx
│   │   ├── DhandlyLogo.tsx
│   │   ├── DhandlyWorkspace.tsx
│   │   ├── ErpModules.tsx
│   │   ├── LandingPage.tsx
│   │   └── StructuredModules.tsx
│   └── lib/
│       ├── ai/
│       │   ├── authorization.ts
│       │   ├── confirmations.ts
│       │   ├── engine.ts
│       │   ├── repeat-intent.ts
│       │   └── tools.ts
│       ├── auth/
│       │   └── context.ts
│       ├── db/
│       │   ├── erp-repository.ts
│       │   ├── local-store.ts
│       │   └── repository.ts
│       ├── finance/
│       │   └── calculator.ts
│       ├── geniffy/
│       │   └── memory.ts
│       ├── i18n/
│       │   ├── chat-actions.ts
│       │   ├── context.tsx
│       │   ├── format.ts
│       │   └── translations.ts
│       ├── pdf/
│       │   ├── chromium-pdf.ts
│       │   ├── invoice-pdf.ts
│       │   └── report-pdf.ts
│       ├── reports/
│       │   └── service.ts
│       ├── supabase/
│       │   ├── client.ts
│       │   └── server.ts
│       ├── api-response.ts
│       ├── env.ts
│       ├── rate-limit.ts
│       └── types.ts
├── supabase/
│   ├── migrations/
│   │   ├── 0001_dhandly_schema.sql
│   │   ├── 0002_admin_and_roles.sql
│   │   ├── 0003_wholesale_erp_upgrade.sql
│   │   ├── 0004_p0_financial_safety_rpcs.sql
│   │   ├── 0005_strict_replay_protection.sql
│   │   ├── 0006_phase1_final_closure.sql
│   │   ├── 0007_phase2_invoice_cancel_hardening.sql
│   │   ├── 0008_phase2_add_order_item.sql
│   │   ├── 0009_phase3_financial_hardening.sql
│   │   ├── 0010_phase3_mandatory_idempotency.sql
│   │   ├── 0011_schema_readiness_check.sql
│   │   ├── 0012_harden_schema_readiness_signatures.sql
│   │   ├── 0013_harden_schema_readiness_catalog_oids.sql
│   │   ├── 0014_harden_public_acl_check.sql
│   │   ├── 0015_enforce_no_rpc_overloads.sql
│   │   ├── 0016_user_language_preference.sql
│   │   └── 0017_schema_readiness_language_check.sql
│   └── seed.sql
├── tests/
│   ├── ai-provider-reliability.test.ts
│   ├── chat-recovery.test.ts
│   ├── dhandly.test.ts
│   ├── erp-upgrade.test.ts
│   ├── health-route.test.ts
│   ├── i18n-and-memory.test.ts
│   ├── live-ai-geniffy.test.ts
│   ├── p0-financial-safety.test.ts
│   ├── p0-remediation-imp1-3.test.ts
│   ├── phase2-batch1-customers.test.ts
│   ├── phase2-batch2-cancel.test.ts
│   ├── phase2-batch3-add-item.test.ts
│   ├── phase2-conversational-reliability.test.ts
│   ├── phase3-security-integrity.test.ts
│   ├── postgres-concurrency.test.ts
│   ├── postgres-integration.test.ts
│   ├── user-language-api.test.ts
│   └── workstream-c-and-pdf.test.ts
├── .env.example
├── .gitignore
├── PRD.md
├── README.md
├── eslint.config.mjs
├── next.config.ts
├── package-lock.json
├── package.json
├── postcss.config.mjs
├── tsconfig.json
└── vitest.config.ts
```

</details>

## Run it locally

Use Node.js 22 and npm. For database-backed development, use a separate Supabase project.

```bash
git clone https://github.com/afrozmiddya/DHANDLY.git
cd DHANDLY
npm ci
cp .env.example .env.local
```

1. Fill in the [environment template](https://github.com/afrozmiddya/DHANDLY/blob/main/.env.example) values in `.env.local`. Set the Supabase URL, anonymous key and server-side service role key. For live memory and chat, configure `GENIFFY_API_KEY` and either Google Gemini or OpenAI. Keep private keys on the server and out of Git.
2. Apply the [migrations](https://github.com/afrozmiddya/DHANDLY/tree/main/supabase/migrations) in order from `0001` through `0017`. Create a test user in Supabase Auth. If using the optional [seed](https://github.com/afrozmiddya/DHANDLY/blob/main/supabase/seed.sql), set `v_owner_id` to that user’s UUID and ensure the user has an owner membership in the seeded shop. Use a disposable database.
3. Run `npm run dev` and open `http://localhost:3000`. For local PDF generation, set `CHROMIUM_PATH` if the browser executable is not detected correctly.

### Verify the project

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

The [CI workflow](https://github.com/afrozmiddya/DHANDLY/blob/main/.github/workflows/postgres-integration.yml) uses PostgreSQL 16. Multi-connection tests require a disposable `TEST_DATABASE_URL`. The [live AI and Geniffy tests](https://github.com/afrozmiddya/DHANDLY/blob/main/tests/live-ai-geniffy.test.ts) also require `LIVE_VERIFY=true` and test credentials. They can consume API credits.

## Tech stack

| Layer | Technology |
| --- | --- |
| Interface | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS 4 |
| Server | Next.js route handlers, Zod, Supabase Auth |
| AI and memory | Google Gemini by default, optional OpenAI, Vercel AI SDK, Geniffy |
| Data | Supabase PostgreSQL with row-level security, Upstash Redis for production rate limits |
| Documents | Chromium, Puppeteer and embedded Noto Sans fonts |
| Testing and delivery | Vitest, PGlite, PostgreSQL, GitHub Actions and Vercel |

## Team

**Techy High** · Buildathon 2026

| Name | Role | GitHub |
| --- | --- | --- |
| Afroz Middya | Project Lead | [@afrozmiddya](https://github.com/afrozmiddya) |
| Adrib Das | Team Member | [@adrib-algo](https://github.com/adrib-algo) |

## Submission checklist

- [x] Link the live application, video overview and presentation.
- [x] Document how Geniffy saves, retrieves and updates customer context.
- [x] Include the environment template and local setup instructions.
- [ ] Add a separate three-minute demo showing save, return, retrieve and continue. The linked 7:34 video is an architecture overview.
- [ ] Confirm submission of the developer feedback form.

### Pre-existing work disclosure

The initial Next.js app, Supabase schema and core ERP modules predated Buildathon 2026. During the event, Techy High worked on transaction safety, duplicate-request handling, role-based permissions and customer-specific Geniffy memory.

---

<p align="center">Built at <a href="https://www.buildathon.studio1hq.com/">Buildathon 2026</a> by Studio1 · Memory by <a href="https://geniffy.com/">Geniffy</a></p>
