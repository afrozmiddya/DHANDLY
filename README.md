<p align="center">
  <img src="https://www.buildathon.studio1hq.com/brand-kit/readme-banner.jpg" alt="Buildathon 2026 by Studio1" width="100%" />
</p>

<h1 align="center">DHANDLY</h1>

<p align="center">AI-powered Digital Khata and Business Operating System for neighbourhood retailers, wholesalers, and distributors.</p>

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
  <a href="#run-it-locally">Run it</a> ·
  <a href="#team">Team</a>
</p>

---

## Demo

| | |
| --- | --- |
| Video (3 minutes) | [Watch the DHANDLY demo](https://drive.google.com/file/d/1NBEEhfQcQmL_y5DmHxlrT1WGc4WOMa3e/view?usp=sharing) |
| Live app | [dhandly.vercel.app](https://dhandly.vercel.app/) |
| Slides (PDF) | [Presentation deck](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/slides.pdf) |
| Problem statement | PS-02 · Digital Khata for Neighbourhood Retail ([all statements](https://www.buildathon.studio1hq.com/problem-statements)) |

## The problem

Neighbourhood shopkeepers frequently manage orders, stock, customer credit and collections using paper khatas, scattered messages and manual calculations. This makes it difficult to track outstanding dues accurately, remember repeat orders and keep business records in sync.

## What we built

DHANDLY turns natural-language business instructions into controlled, structured operations while keeping PostgreSQL as the authoritative financial ledger.

- **Conversational Digital Khata:** Create orders and invoices, record payments, check dues, and draft reminders through an AI assistant in English, Bengali or Hindi.
- **Persistent customer context:** Retrieve customer-specific Geniffy memories across conversations to help reconstruct repeat orders and update remembered payment context.
- **Business workspace:** Manage customers, products, stock, purchases, expenses, deliveries, collections and reports from a structured dashboard, with role-based access and server-validated transactions.

## How Geniffy is used

Geniffy is part of the core order and payment workflow, not a separate chatbot feature. PostgreSQL remains the source of truth for prices, stock, purchase history, balances and payment records.

| Step | What happens | Code |
| --- | --- | --- |
| Save | After a successful order, customer-scoped context is saved using `space.memories.add()`. | [Memory engine](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/geniffy/memory.ts) · [Business tools](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/ai/tools.ts) |
| Return | A customer asks for a repeat order in a new conversation, without needing to re-enter the previous order details. | [Chat API](https://github.com/afrozmiddya/DHANDLY/blob/main/src/app/api/chat/route.ts) · [AI engine](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/ai/engine.ts) |
| Retrieve | `retrieveScopedMemory()` calls `space.briefing()` with the customer project label and filters the result before passing context to the AI. | [Scoped retrieval](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/geniffy/memory.ts) |
| Continue | The assistant uses the context and current database records to prepare a repeat-order draft for confirmation. After a payment, `correctCustomerPaymentMemory()` updates stale payment context via `space.memories.correct()` when matching memories exist. | [Order and payment tools](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/ai/tools.ts) · [Memory correction](https://github.com/afrozmiddya/DHANDLY/blob/main/src/lib/geniffy/memory.ts) |

- **Spaces:** One Geniffy space per shop, with customer-level project labels, tags and server-side filtering to separate customer contexts.
- **Data:** Use synthetic or consented demo data only. The database is authoritative; memories must never determine the ledger balance or stock quantity.
- **Privacy limitation:** A dedicated end-user "Forget me" workflow has not been verified and is not claimed as complete.

**Example:** A customer previously ordered 5 kg rice, 1 kg sugar and 2 kg atta. In a separate conversation, the shopkeeper asks for the same order plus 2 kg atta. DHANDLY retrieves context, reconstructs the order using current database prices and stock, and requests confirmation before executing it.

## Impact

- A repeat customer can request an order in one conversation rather than re-entering every product from the last order.
- Shop owners can view deliveries, outstanding dues and collections from the same authoritative database.
- Transaction validation, confirmations, idempotency and audit records protect business operations from unintended or duplicated AI mutations.

In the synthetic demo, a seeded invoice of ₹540 with a ₹90 payment leaves ₹450 outstanding. This is computed from the ledger, not generated by the AI. The [demo recording package](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/DEMO_RECORDING_PACKAGE.md) explains the reproducible scenario. Real-world time savings have not yet been measured.

## How it works

![DHANDLY architecture](https://raw.githubusercontent.com/afrozmiddya/DHANDLY/main/docs/architecture.png)

The Next.js workspace sends requests to the chat API. The AI engine retrieves scoped Geniffy context, interprets the message and selects a Zod-validated business tool. Server-side authorization and confirmation gates protect mutations; Supabase PostgreSQL transactions enforce stock, order, payment and ledger rules. Geniffy context is saved or corrected after successful business actions.

## Project structure

```
.
├── README.md                   # Project overview and submission
├── PRD.md                      # Detailed product requirements
├── .env.example                # Environment variable template
├── .github/workflows/          # PostgreSQL integration and CI checks
├── docs/
│   ├── slides.pdf              # Buildathon presentation
│   ├── architecture.png        # Architecture diagram
│   └── ...                     # Demo, requirements and release evidence
├── public/
│   ├── brand/                  # Application logo assets
│   └── fonts/                  # PDF fonts (English, Bengali, Hindi)
├── src/
│   ├── app/                    # Pages and server-side API routes
│   ├── components/             # UI and business workspace
│   └── lib/
│       ├── ai/                 # AI engine and validated tools
│       ├── geniffy/            # Scoped Geniffy integration
│       ├── db/                 # Database repositories
│       ├── auth/               # Authentication and shop context
│       └── pdf/                # Invoice and report generation
├── supabase/
│   ├── migrations/             # Schema and transaction migrations
│   └── seed.sql                # Synthetic demo seed
├── scripts/                    # Demo provisioning and CI verification
└── tests/                      # Unit, integration and concurrency tests
```

## Run it locally

Requirements: Node.js 22 (the CI version), npm, and a disposable Supabase project for database-backed development.

```bash
git clone https://github.com/afrozmiddya/DHANDLY.git
cd DHANDLY
npm ci
cp .env.example .env.local
```

1. Configure the Supabase, Geniffy and AI provider variables in `.env.local` using [the environment template](https://github.com/afrozmiddya/DHANDLY/blob/main/.env.example). Production also requires distributed rate limiting via Upstash Redis.
2. For a fresh, disposable development database, apply all [Supabase migrations](https://github.com/afrozmiddya/DHANDLY/tree/main/supabase/migrations) in numeric order (0001–0017). Provision a demo account and use [the synthetic seed](https://github.com/afrozmiddya/DHANDLY/blob/main/supabase/seed.sql) only in a demo/test environment, never in production.
3. Start the application:

```bash
npm run dev
```

Open `http://localhost:3000` on the machine running the development server.

Never commit `.env.local` or real credentials. Keep `GENIFFY_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, AI provider keys and Redis credentials server-side.

### Verify the project

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

PostgreSQL multi-connection tests require a disposable database and `TEST_DATABASE_URL`. Live AI and Geniffy tests require configured test credentials and `LIVE_VERIFY=true`. See the [CI workflow](https://github.com/afrozmiddya/DHANDLY/blob/main/.github/workflows/postgres-integration.yml) and [release acceptance report](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/FINAL_RELEASE_ACCEPTANCE_REPORT.md) for scope and evidence.

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 15 · React 19 · TypeScript · Tailwind CSS 4 |
| Backend | Next.js App Router API routes · Zod |
| Database & auth | Supabase PostgreSQL · Supabase Auth · Row Level Security |
| AI model | Google Gemini (default) · OpenAI-compatible alternative · Vercel AI SDK |
| Memory | Geniffy TypeScript SDK |
| Rate limiting | Upstash Redis |
| PDF generation | Chromium · Puppeteer · Unicode fonts |
| Testing & deployment | Vitest · GitHub Actions · Vercel |

## Team

| Name | Role | GitHub |
| --- | --- | --- |
| Afroz Middya | Developer / repository owner | [@afrozmiddya](https://github.com/afrozmiddya) |

## Submission checklist

- [ ] Verify the public demo video demonstrates save, return, retrieve and continue.
- [x] Geniffy is used in the core flow, with links to the files above.
- [x] Demo video URL and slides (PDF) are linked.
- [x] `.env.example` is included and local environment files are ignored.
- [ ] Verify credentials are not exposed, including historical commits.
- [ ] Developer feedback form is submitted.

### Pre-existing work disclosure

DHANDLY's initial Next.js application, Supabase schema and core ERP modules existed prior to the Buildathon 2026 event period. During the event period the project hardened financial RPCs, idempotency, RBAC and Geniffy shop-scoped, customer-separated memory integration.

### Further documentation

- [Detailed product requirements](https://github.com/afrozmiddya/DHANDLY/blob/main/PRD.md)
- [Demo recording package](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/DEMO_RECORDING_PACKAGE.md)
- [Known limitations](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/KNOWN_LIMITATIONS.md)
- [Release checklist](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/RELEASE_CHECKLIST.md)
- [Production verification runbook](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/PRODUCTION_VERIFICATION_RUNBOOK.md)
- [Backup and recovery runbook](https://github.com/afrozmiddya/DHANDLY/blob/main/docs/BACKUP_AND_RECOVERY_RUNBOOK.md)

Historical phase reports, handovers, reference notes, brand exports and original template assets remain recoverable from the [pre-cleanup snapshot](https://github.com/afrozmiddya/DHANDLY/tree/ad6118d45fc6defd347b66976be36452631ea875) in Git history. Repository cleanup is not a production verification or deployment.

---

<p align="center">Built at <a href="https://www.buildathon.studio1hq.com/">Buildathon 2026</a> by Studio1 · Memory by <a href="https://geniffy.com/">Geniffy</a></p>
