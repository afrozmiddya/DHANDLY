# DHANDLY — Master Project Handover

Last consolidated: 16 December 2026

## 1. Project Overview

**Project:** DHANDLY  
**Category:** AI-powered business management system  
**Buildathon Problem Statement:** PS-02 — Digital Khata for Neighbourhood Retail

**Live application:** https://dhandly.vercel.app/

**GitHub:** https://github.com/afrozmiddya/DHANDLY.git

DHANDLY is a chat-first AI Business Operating System designed for neighbourhood retailers, kirana shops, wholesalers, and small businesses.

It aims to replace fragmented WhatsApp conversations, handwritten khatas, and manual business calculations with a unified system.

The application combines:

- Conversational business operations.
- Customer management.
- Orders and invoices.
- Payments and outstanding balances.
- Inventory and stock management.
- Supplier and purchase management.
- Expenses.
- AI-powered business assistance.
- Persistent customer memory through Geniffy.
- A PostgreSQL-backed financial ledger.

## 2. Core Product Philosophy

DHANDLY must not become another generic chatbot.

Its purpose is to let business owners operate their businesses through natural language while maintaining reliable transactional records.

Example:

A shopkeeper receives:

"Give Rahim 5 kg rice and 2 kg atta. He will pay tomorrow."

The system should:

1. Identify Rahim.
2. Understand the requested products and quantities.
3. Retrieve relevant customer context.
4. Create the appropriate order after satisfying authorization and confirmation requirements.
5. Record the payment promise where supported.
6. Update the customer ledger.
7. Preserve the interaction context.
8. Recall relevant information during future conversations.

The AI must not invent prices, balances, stock, or payment history.

PostgreSQL remains authoritative for financial and transactional facts.

Geniffy provides persistent contextual memory.

## 3. Technology Stack

Previously documented stack:

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 App Router |
| Language | TypeScript |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| AI | Gemini |
| Persistent memory | Geniffy 0.8.0 |
| Rate limiting | Upstash Redis |
| PDF generation | pdf-lib |
| Testing | Vitest |
| Database integration testing | PGlite |
| Deployment | Vercel |

The new agent must verify the actual versions from the latest package files.

Do not upgrade dependencies simply because a newer version exists.

## 4. Project Development History

### Initial implementation

DHANDLY started as a Next.js application with:

- Supabase authentication.
- PostgreSQL database.
- Initial admin console.
- Landing page.
- Core shop-management functionality.

### Database and transaction foundation

Migration `0003` introduced:

- Suppliers.
- Purchases.
- Purchase returns.
- Composite foreign-key constraints.
- Customer balance view.

### Transaction safety — Phase 1

Migrations `0004` through `0006` introduced important transaction infrastructure.

Reported implementation:

- SECURITY DEFINER database functions.
- Idempotency payload hashes.
- Request locking.
- Lease fencing through `chat_request_locks`.
- Transactional expense creation.
- AI authorization safeguards.
- Geniffy customer-memory scoping.

### Conversational operations — Phase 2

Migrations `0007` and `0008` introduced:

- Customer updates.
- Invoice cancellation.
- Adding order items.
- Multi-turn pronoun resolution.
- Conversation history handling.
- Gemini retry mechanisms.

### Financial operations and RBAC — Phase 3

Migrations `0009` and `0010` introduced:

- Payment correction.
- Standalone invoice creation.
- Purchase creation.
- Supplier payment recording.
- Opening balance management.
- Stock adjustments.
- Owner, manager, and staff roles.
- Fail-closed Upstash rate limiting.

### Schema and integration hardening — Phase 4

Migrations `0011` through `0015` were reported to address:

- Schema readiness.
- Geniffy version pinning.
- Live schema synchronization.
- Removal of an obsolete five-argument `correct_order_item_tx` overload.
- Deduplication of empty "Edge Finance Buyer" rows.
- Customer uniqueness constraints.

**Important:** Previous reports conflict about whether migrations `0013`–`0015` were applied in production. The new agent must verify the live database directly.

## 5. Reported Existing Features

The following functionality has been documented in earlier project audits. Each feature must be checked against the current repository and deployed application.

### Authentication and access control

- User authentication.
- Shop access.
- Owner role.
- Manager role.
- Staff role.
- Role-based permissions.

### Customer management

- Customer creation.
- Customer updates.
- Customer records.
- Customer outstanding balances.
- Customer transaction history.

### Product and inventory management

- Product records.
- Stock adjustments.
- Inventory-related transactions.

### Orders

- Order creation.
- Adding order items.
- Editing order items.
- Removing order items.
- Conversational order handling.

### Invoices

- Invoice generation.
- Standalone invoice creation.
- Invoice cancellation.
- PDF invoice export.

### Payments

- Payment recording.
- Payment correction.
- Customer balance updates.
- Transactional financial operations.

### Returns and suppliers

- Supplier management.
- Purchase management.
- Purchase returns.
- Supplier payment recording.

### Expenses

- Expense creation.
- Transactional expense operations.

### AI assistant

- Natural-language business instructions.
- Tool-based execution.
- Conversation history.
- Multi-turn contextual understanding.
- Gemini integration.

### Geniffy memory

Reported integration:

- Geniffy SDK pinned to version `0.8.0`.
- `briefing()` for retrieving contextual memory.
- `memories.add()` for saving new information.
- `memories.correct()` for correcting existing information.
- Customer-specific memory scope using identifiers such as `[customer:<id>]`.

Relevant reported source file:

`src/lib/geniffy/memory.ts`

The exact current implementation must be inspected.

### Platform administration

- Platform admin functionality.
- Shop-level management.
- Health and readiness endpoints.

## 6. Financial Data Architecture

The fundamental architectural decision is:

**PostgreSQL is the source of truth for financial and transactional data.**

Geniffy must not replace the financial ledger.

| Data | Authoritative source |
|---|---|
| Customer balance | PostgreSQL |
| Invoice total | PostgreSQL |
| Payment amount | PostgreSQL |
| Outstanding dues | PostgreSQL |
| Product stock | PostgreSQL |
| Purchase records | PostgreSQL |
| Supplier balances | PostgreSQL |
| Customer preferences | Geniffy, where appropriate |
| Conversational context | Geniffy |
| Payment promises and contextual notes | Geniffy, with corresponding transactional records where applicable |

AI responses must be grounded in database results for exact financial values.

A remembered statement must never override an authoritative ledger entry.

## 7. Geniffy Integration — Critical Audit Area

The Buildathon requires Geniffy to be a central part of DHANDLY.

Previously reported operations:

1. Retrieve relevant memory using `briefing()`.
2. Save new memories using `memories.add()`.
3. Correct outdated or incorrect memories using `memories.correct()`.

The implementation must prove the complete lifecycle:

**Save → Return → Retrieve → Continue**

Example:

First interaction:

"Rahim usually orders 5 kg rice and 2 kg atta."

The system saves relevant contextual information.

Later interaction:

"Same as last time, plus 2 kg atta."

The assistant must:

1. Identify Rahim.
2. Retrieve the correct memory.
3. Interpret the previous order.
4. Add the additional quantity.
5. Retrieve current product and price information from PostgreSQL.
6. Present the order for the required confirmation.
7. Create the transaction safely.
8. Save or correct relevant memory.

### Critical memory-space question

The official problem statement specifies:

- One memory space per shop.
- Each customer must remain separate.

Earlier reports describe customer-scoped Geniffy spaces.

The new agent must determine whether the current architecture actually satisfies the official requirement.

Do not assume that a separate memory space for every customer is equivalent to one shared shop memory space with customer separation.

If the implementation does not satisfy the rule, document the gap and propose a compliant architecture before modifying it.

### Required isolation tests

Test:

- Two different shops cannot access each other's memory.
- Two customers in one shop cannot accidentally share personal context.
- A memory retrieval returns only relevant customer context.
- A repeat-order request retrieves the correct customer history.
- Payment corrections update the appropriate memory.
- Incorrect memories can be corrected.
- A new session can retrieve previously saved context.

## 8. Previously Reported Test Results

Earlier project report:

| Test/check | Reported result |
|---|---|
| TypeScript typecheck | Passed |
| Lint | Passed |
| Vitest | 77 passed, 19 skipped |
| Test files | 10/12 passed |
| PGlite integration | 10/10 passed |
| PostgreSQL concurrency | 17 skipped locally without TEST_DATABASE_URL |
| Live AI/Geniffy tests | 2 skipped without LIVE_VERIFY=true |

These results belong to an earlier verification point.

The new agent must rerun the checks on the latest branch.

Do not use old test results as proof that the latest commit passes.

### CI history

Earlier CI run:

`49717832723`

This was associated with an earlier commit and must not be treated as verification of the latest feature branch.

## 9. GitHub State

Last recorded repository state:

### Main branch

`2b25b64e6b217e0ad911a2d0ac6d1e7bc3e2a7c8`

### Feature branch

`fix/p0-remediation-phase-1`

Recorded HEAD:

`085711f0e0b39a8cc3a950dc99c47ad8e0f22f91`

### Pull Request

PR #1:

`fix/p0-remediation-phase-1` → `main`

Previously reported:

- Open.
- Unmerged.
- Mergeable.
- 93 changed files.
- Approximately 18,094 additions and 1,236 deletions.

The new agent must fetch and verify the actual current state.

Do not merge the PR without explicit approval.

## 10. Production and Infrastructure Risks

### Supabase

Earlier reports did not consistently establish:

- Whether all migrations are applied.
- Whether production schema matches the current branch.
- Whether backup and point-in-time recovery are enabled.
- Whether production database constraints match the latest migration files.

The user now has access to the Supabase dashboard.

The agent should inspect the configuration and collect evidence.

Do not run migrations or modify production data without approval.

### Vercel

Production URL:

https://dhandly.vercel.app/

Previously reported health endpoint:

`/api/health`

Earlier checks confirmed that several environment variables appeared configured, but that did not establish that all production services were healthy.

The agent must verify:

- Production deployment commit.
- Supabase connectivity.
- Schema readiness.
- Geniffy connectivity.
- Gemini connectivity.
- Upstash connectivity.
- Application URL configuration.
- Production runtime errors.

### Upstash

Production distributed rate limiting was reported as fail-closed.

Previously documented environment variables:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

Verify their presence and service health through authorized dashboards.

Never print secrets in reports or terminal output.

### QA demo credentials

A previous audit identified QA-007 demo credential rotation as unresolved.

Check whether this remains relevant.

Do not rotate credentials without approval.

## 11. Dependency Security Risk

An earlier `npm audit --omit=dev` report identified:

- 9 high-severity advisories.
- 1 moderate-severity advisory.
- 0 critical advisories.

Affected packages included:

- `ai@4.3.19`
- `@ai-sdk/google@1.2.22`
- `@ai-sdk/openai@1.3.24`
- `@ai-sdk/provider-utils@2.2.8`
- `@ai-sdk/react@1.2.12`
- `@ai-sdk/ui-utils@1.2.11`
- `jsondiffpatch@0.6.0`
- `zod@3.25.76`
- `next@15.5.29`
- A nested `postcss@8.4.31`

These are historical findings and must be rechecked.

Do not blindly execute:

`npm audit fix --force`

Review compatibility and isolate major dependency upgrades into separate changes.

## 12. Deferred Product Enhancements

The following items were deliberately deferred and must not distract from production-readiness verification and Buildathon compliance.

### Bengali and Hindi support

Future language support:

- English.
- Bengali.
- Hindi.

Potential scope:

- Bengali text.
- Hindi text.
- Bengali voice notes.
- Local-language reminders.
- Multilingual assistant responses.

### Structured purchase history

Future requirement:

Understand requests such as:

"Same as last week, plus 2 kg atta."

Purchase history should be retrieved from structured PostgreSQL data using:

- `customer_id`
- `order_id`
- `product_id`
- Quantity.
- Price.
- Transaction date.

Do not store the entire purchase history as free-form Geniffy memory.

Geniffy should provide contextual recall; PostgreSQL should provide exact historical transaction details.

These are future enhancements, not automatic approval for implementation.

## 13. Important Known Risks and Contradictions

The new agent must investigate:

1. Whether the latest feature branch is still current.
2. Whether PR #1 contains unfinished or conflicting changes.
3. Whether production runs the expected commit.
4. Whether migrations `0013`–`0015` are actually applied.
5. Whether database schema readiness matches the latest code.
6. Whether the production Upstash service works.
7. Whether Geniffy memory isolation satisfies the official requirement.
8. Whether cross-session repeat-order recall works.
9. Whether the latest CI run passes.
10. Whether the dependency advisories remain unresolved.
11. Whether demo credentials or public test accounts expose risks.
12. Whether the application is genuinely ready for public demonstration.

## 14. Required Audit Output

Before implementation, produce a report containing:

### A. Repository

- Current branch.
- Current HEAD.
- Main HEAD.
- Remote synchronization.
- PR status.
- Latest CI status.
- Uncommitted changes.

### B. Application

- Working pages.
- Working features.
- Broken features.
- API health.
- Runtime errors.
- Deployment commit.

### C. Database

- Applied migrations.
- Missing migrations.
- Schema readiness.
- Important constraints.
- Backup status.

### D. Geniffy

- SDK version.
- Memory-space design.
- Shop isolation.
- Customer isolation.
- Save workflow.
- Retrieval workflow.
- Correction workflow.
- Cross-session demonstration.

### E. Security

- Dependency vulnerabilities.
- Authentication and authorization.
- Rate limiting.
- Secret handling.
- Input validation.
- Transaction safety.

### F. Buildathon compliance

- Official PS-02 requirements.
- Geniffy eligibility.
- Memory demonstration.
- Repeat-order workflow.
- Demo readiness.
- Submission readiness.

### G. Final verdict

Use one of:

- GO
- CONDITIONAL GO
- NO-GO

Every verdict must include supporting evidence and unresolved blockers.

## 15. Final Architectural Principle

DHANDLY must maintain a strict division of responsibility:

**Geniffy remembers context. PostgreSQL remembers facts. AI interprets requests. Transaction functions enforce business rules.**

Never allow an AI-generated assumption or stale memory to silently alter financial records.

That principle must remain intact throughout future development.