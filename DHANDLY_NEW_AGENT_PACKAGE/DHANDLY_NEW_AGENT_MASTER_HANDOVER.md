# DHANDLY
# NEW AGENT MASTER HANDOVER

**Project:** DHANDLY — AI-Powered Digital Khata for Neighbourhood Retail

**Selected Buildathon Problem:** PS-02 — Digital Khata for Neighbourhood Retail

**Repository:** https://github.com/afrozmiddya/DHANDLY.git

**Live Application:** https://dhandly.vercel.app/

**Document Purpose:** Complete technical, product, infrastructure, competition, and execution handover for a new Antigravity agent.

**Reference Date:** 16 December 2026

---

# 1. EXECUTIVE SUMMARY

DHANDLY is an AI-powered business operating system designed for neighbourhood retailers.

Its objective is to simplify everyday retail operations through:

- Digital customer khata.
- Customer balance and dues tracking.
- Inventory and product management.
- Orders and invoicing.
- Payment recording.
- Supplier and purchase management.
- Expense management.
- AI-powered business assistance.
- Persistent conversational context through Geniffy.

DHANDLY is being prepared for Buildathon 2026 under PS-02.

The next agent must not assume that previously reported functionality is production-ready.

The first responsibility is to inspect the current repository, deployment, database, infrastructure, and Geniffy integration.

**The project must be audited before further implementation.**

## Core Architecture Principle

Geniffy remembers context.

PostgreSQL remembers facts.

AI interprets requests.

Transaction functions enforce business rules.

Financial records must never depend on AI-generated guesses.

---

# 2. PROJECT LINKS

| Resource | Link |
|---|---|
| GitHub Repository | https://github.com/afrozmiddya/DHANDLY.git |
| Live Application | https://dhandly.vercel.app/ |
| Buildathon Brand Kit | https://www.buildathon.studio1hq.com/brand-kit#deck |
| Buildathon Problem Statements | https://www.buildathon.studio1hq.com/problem-statements |
| Buildathon Presentation Template | https://www.buildathon.studio1hq.com/brand-kit/Buildathon-2026-Presentation-Template.pdf |

---

# 3. PROBLEM STATEMENT

## PS-02 — Digital Khata for Neighbourhood Retail

Neighbourhood retailers frequently manage customer credit, purchases, payments, inventory, and daily operations through paper registers and disconnected applications.

This creates problems such as:

- Difficulty tracking customer dues.
- Inaccurate or outdated purchase records.
- Manual payment collection tracking.
- Repetitive order entry.
- Poor visibility into daily business activity.
- Lack of accessible business assistance.

DHANDLY aims to provide one connected platform for these activities.

Its differentiating capability is conversational business assistance with persistent contextual memory.

---

# 4. TECHNOLOGY STACK

The previously reported stack includes:

| Layer | Technology |
|---|---|
| Frontend | Next.js App Router |
| Language | TypeScript |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| AI | Gemini |
| Contextual Memory | Geniffy |
| Rate Limiting | Upstash Redis |
| PDF Generation | pdf-lib |
| Testing | Vitest |
| PostgreSQL Testing | PGlite |
| Deployment | Vercel |

These versions and integrations must be independently verified against the current repository.

Do not assume historical package versions are still accurate.

Geniffy was previously reported as pinned to version 0.8.0. Verify the actual dependency and API compatibility.

---

# 5. REPORTED PRODUCT FEATURES

The following capabilities were previously reported.

They are not automatically verified as production-ready.

## Authentication and Access Control

- User authentication.
- Shop-level isolation.
- Owner, manager, and staff roles.
- Role-based access control.

## Customer Management

- Customer registration.
- Customer details.
- Customer balance tracking.
- Credit and dues management.
- Payment history.

## Product and Inventory Management

- Product creation.
- Product updates.
- Stock management.
- Product pricing.

## Orders and Invoices

- Order creation.
- Invoice generation.
- PDF export.
- Invoice cancellation.

## Payments

- Payment recording.
- Payment corrections.
- Transaction history.

## Suppliers and Purchases

- Supplier management.
- Purchase recording.
- Supplier balances.

## Expenses

- Expense recording.
- Business expense tracking.

## AI Assistant

- Conversational business assistance.
- Contextual memory.
- Business-related queries.
- Natural-language requests.

## Platform Administration

- Platform administration dashboard.
- Health checks.
- Schema readiness checks.

The new agent must inspect actual routes, components, server actions, API endpoints, database functions, and migrations before confirming these capabilities.

---

# 6. CRITICAL ARCHITECTURE REQUIREMENTS

DHANDLY must maintain a strict distinction between contextual memory and authoritative business records.

## PostgreSQL Must Remain Authoritative

PostgreSQL must provide exact values for:

- Customer balances.
- Invoice totals.
- Payments.
- Orders.
- Product prices.
- Inventory quantities.
- Supplier balances.
- Purchase records.
- Expenses.

AI must not independently calculate or invent authoritative financial records.

## Geniffy Must Handle Context

Geniffy should retain useful conversational context.

Examples:

- Customer preferences.
- Previously discussed requests.
- Conversation continuity.
- Relevant business context.

Geniffy must not replace structured transactional records.

## AI Must Interpret Requests

The AI assistant should interpret natural-language requests and identify the required business operation.

Example:

"Same as last week, plus 2 kg atta."

The assistant must understand the request, retrieve the relevant historical transaction from PostgreSQL, and use current product information.

It must not invent missing order details.

## Transaction Functions Must Enforce Business Rules

All important financial operations must be validated server-side.

This includes:

- Payment recording.
- Invoice cancellation.
- Balance correction.
- Order creation.
- Stock deduction.
- Purchase recording.

Client-side validation alone is insufficient.

---

# 7. GENIFFY — CRITICAL BUILDATHON REQUIREMENT

Geniffy integration is an eligibility requirement.

A basic API call is not enough.

The application must demonstrate genuine contextual memory.

## Required Memory Lifecycle

1. Save.
2. End session.
3. Return.
4. Retrieve.
5. Continue.
6. Correct.

The agent must verify that the application can genuinely perform this lifecycle.

## Required Demonstration

A retailer interacts with DHANDLY.

The assistant saves relevant context through Geniffy.

The user ends the session.

The user returns in a new session.

The assistant retrieves relevant context before performing the requested action.

The assistant then continues the conversation using that context.

The application should also demonstrate memory correction.

## Critical Memory Isolation Question

Official contest requirements specify one Geniffy memory space per shop, with customers separated within that shop's memory space.

Previous implementation reports described customer-scoped Geniffy spaces.

This requires an explicit compliance audit.

The new agent must inspect:

- Geniffy space creation.
- Space identifiers.
- Shop isolation.
- Customer separation.
- Memory retrieval filters.
- Memory creation.
- Memory correction.
- Cross-session persistence.

Do not assume the current implementation satisfies the official requirement.

## Previously Reported Integration

Reported source file:

`src/lib/geniffy/memory.ts`

Reported API methods:

- `briefing()`
- `memories.add()`
- `memories.correct()`

Verify the current SDK and actual implementation before using these methods.

---

# 8. REQUIRED PS-02 FUNCTIONALITY

The following capabilities deserve priority.

## Repeat Orders

Example:

"Same as last week, plus 2 kg atta."

Expected workflow:

1. Retrieve relevant Geniffy context.
2. Identify the customer.
3. Retrieve the exact historical order from PostgreSQL.
4. Retrieve current product prices.
5. Check current stock.
6. Calculate the proposed order using trusted server-side data.
7. Present the order for confirmation.
8. Execute the transaction only after confirmation.
9. Save relevant conversational context.

## Customer Dues

The assistant should answer questions such as:

"Who owes me money?"

It must retrieve exact balances from PostgreSQL.

## Payment Reminders

The assistant should identify customers with outstanding dues and prepare reminder drafts.

It must not send external messages without explicit authorization.

## Daily Delivery List

The retailer should be able to obtain a daily delivery list based on actual orders.

## Payment Collection List

The retailer should be able to identify customers whose payments need collection.

All these features require accurate database-backed results.

---

# 9. DATABASE AND MIGRATION HISTORY

Earlier reports referenced migrations numbered 0003 through 0015.

The most recent reported migration work included:

- Migration `0015_enforce_no_rpc_overloads.sql`.
- PostgreSQL integration test updates.
- PGlite integration testing.
- RPC overload restrictions.

Historical reports indicated that migrations 0013–0015 had been applied.

Other reports previously stated that production migration state was unverified.

These reports conflict.

Therefore:

**The new agent must inspect the actual production migration state.**

Do not infer production schema state from local files.

Verify:

- Current migration files.
- Migration execution history.
- Production schema.
- RPC definitions.
- Function permissions.
- RLS policies.
- Database constraints.
- Foreign keys.
- Transaction safety.
- Backup and recovery availability.

No production migration may be executed without explicit user approval.

---

# 10. HISTORICAL GITHUB STATE

The following values were recorded on 16 December 2026.

They are historical and must be refreshed.

| Item | Previously Reported Value |
|---|---|
| Main branch HEAD | `2b25b64e6b217e0ad911a2d0ac6d1e7bc3e2a7c8` |
| Feature branch | `fix/p0-remediation-phase-1` |
| Feature HEAD | `085711f0e0b39a8cc3a950dc99c47ad8e0f22f91` |
| Pull Request | #1 |
| PR status | Open, unmerged |
| Files changed | 93 |
| Insertions | +18,094 |
| Deletions | -1,236 |

The new agent must:

1. Fetch the latest remote state.
2. Inspect all branches.
3. Inspect the open pull request.
4. Compare main and feature branches.
5. Inspect uncommitted changes.
6. Identify conflicts.
7. Confirm the actual deployment commit.

Do not merge the pull request without explicit user approval.

---

# 11. HISTORICAL TEST RESULTS

Previously reported results:

| Test | Historical Result |
|---|---|
| TypeScript | Passed |
| Lint | Passed |
| Unit tests | 77 passed |
| Skipped tests | 19 |
| Test files | 10/12 passed |
| PGlite integration | 10/10 |
| PostgreSQL concurrency | 17 skipped locally |
| Live AI/Geniffy tests | 2 skipped |

These results must not be treated as current verification.

Run the complete available test suite again.

Pay particular attention to skipped tests.

A skipped integration test is not a successful production verification.

---

# 12. SECURITY AND INFRASTRUCTURE

Verify the following infrastructure.

## Supabase

- Authentication.
- Database connectivity.
- RLS policies.
- Migration state.
- Backup/PITR availability.
- Database constraints.
- Function permissions.

## Vercel

- Active production deployment.
- Deployment commit.
- Environment variables.
- Build status.
- Runtime logs.
- Production application health.

## Upstash

Previously reported environment variables:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

Verify actual configuration and connectivity.

## Geniffy

- SDK availability.
- API connectivity.
- Space configuration.
- Memory persistence.
- Cross-session retrieval.

## Gemini

- API connectivity.
- Environment configuration.
- Error handling.
- Rate limits.
- Fallback behavior.

Never expose environment variable values, tokens, passwords, or API keys in logs or reports.

Do not rotate credentials without approval.

---

# 13. KNOWN SECURITY AND DEPENDENCY CONCERNS

A previous dependency audit reportedly identified:

- 9 high vulnerabilities.
- 1 moderate vulnerability.
- 0 critical vulnerabilities.

The affected dependency groups reportedly included AI SDK packages, Zod, Next.js, and PostCSS.

These findings are historical.

Run a fresh audit.

Do not blindly run:

`npm audit fix --force`

Review dependency changes and compatibility before applying them.

---

# 14. OFFICIAL BUILDATHON REQUIREMENTS

Previously reviewed official materials indicated the following requirements.

## Geniffy

- Meaningful Geniffy integration.
- Persistent memory.
- Cross-session retrieval.
- Proper memory isolation.
- Memory retrieval before action.
- Real interaction-driven memory creation.

## Submission

- Working application.
- Source repository.
- README.
- Geniffy integration explanation.
- Source-code references.
- Demonstration video.
- Presentation deck.
- Developer feedback form.

## Presentation

The official presentation template contains seven slides:

1. Cover and team.
2. Problem.
3. Solution.
4. How it works.
5. Demo, live application, repository, and video.
6. Impact and next 30 days.
7. Team and thank you.

The official rulebook and presentation template previously showed different video durations.

The rulebook indicated three minutes, while the template indicated two minutes.

Verify the organizer's latest instructions before submission.

## Pre-existing Work Disclosure

DHANDLY existed before the event.

The team must accurately disclose:

- Which components existed before the event.
- Which components were modified during the event.
- Which components were newly implemented.
- Which components demonstrate the Geniffy integration.

Never falsify commit history or development dates.

---

# 15. HISTORICAL COMPETITION TIMELINE

The following schedule was recorded from official materials reviewed on 16 December 2026.

| Event | Previously Reported Date |
|---|---|
| Online submission deadline | 19 December 2026 |
| Judging | 20–22 December 2026 |
| Shortlist announcement | 23 December 2026 |
| Live final | 26 December 2026 |
| Live final time | 10 AM–5 PM |
| Venue | Regent Education and Research Foundation, Barrackpore, Kolkata |

Verify current organizer announcements.

---

# 16. JUDGING CRITERIA

Previously reported judging weights:

| Criterion | Weight |
|---|---:|
| Geniffy depth | 30% |
| Technical execution | 20% |
| Problem and impact | 20% |
| Memory moment/demo | 15% |
| UX and creativity | 15% |

Geniffy is the highest-weighted category.

A visually polished dashboard cannot compensate for an incomplete or non-compliant memory implementation.

---

# 17. EXECUTION ROADMAP

The new agent must follow these phases in order.

Only whole-number phases are permitted.

Do not introduce subphases such as 1.1 or 2.1.

## PHASE 1 — CURRENT STATE AUDIT

Read-only inspection.

- Verify GitHub state.
- Inspect branches and pull requests.
- Inspect repository structure.
- Inspect package versions.
- Inspect database migrations.
- Inspect tests.
- Inspect production deployment.
- Inspect infrastructure.
- Inspect Geniffy integration.
- Identify blockers.

Deliverable: complete evidence-based audit.

No implementation before audit approval.

## PHASE 2 — BUILDATHON ELIGIBILITY AND GENIFFY COMPLIANCE

- Verify Geniffy space architecture.
- Verify shop isolation.
- Verify customer separation.
- Verify memory lifecycle.
- Verify cross-session retrieval.
- Verify memory correction.
- Verify retrieval before actions.
- Identify missing functionality.

Deliverable: compliance report and required implementation list.

## PHASE 3 — CORE PS-02 FUNCTIONALITY

- Repeat-order understanding.
- Customer dues.
- Payment reminder drafts.
- Daily delivery list.
- Payment collection list.
- Database-backed AI responses.

Deliverable: working core PS-02 flows.

## PHASE 4 — DATABASE AND TRANSACTION RELIABILITY

- Verify transactional integrity.
- Verify financial calculations.
- Verify RPC restrictions.
- Verify database constraints.
- Verify concurrency handling.
- Verify cancellation and correction flows.

Deliverable: database reliability report and passing tests.

## PHASE 5 — SECURITY AND INFRASTRUCTURE READINESS

- Authentication.
- RBAC.
- RLS.
- API validation.
- Rate limiting.
- Secrets management.
- Supabase.
- Vercel.
- Upstash.
- Geniffy.
- Gemini.
- Dependency audit.

Deliverable: security and infrastructure readiness report.

## PHASE 6 — UX AND DEMONSTRATION

- Fix critical UX problems.
- Prepare realistic demo data.
- Test the complete retailer workflow.
- Prepare cross-session memory demonstration.
- Verify all important flows.

Deliverable: reproducible live demonstration.

## PHASE 7 — DOCUMENTATION AND SUBMISSION

- README.
- Architecture documentation.
- Geniffy integration documentation.
- Presentation deck.
- Demo video.
- Required evidence.
- Developer feedback form.

Deliverable: complete submission package.

## PHASE 8 — FINAL VERIFICATION AND SUBMISSION LOCK

- Full regression tests.
- Production smoke tests.
- Geniffy compliance recheck.
- Live demonstration rehearsal.
- Repository verification.
- Submission verification.

Deliverable: final GO / NO-GO assessment.

## PHASE 9 — POST-BUILDATHON PRODUCT DEVELOPMENT

Only after contest-critical work is complete:

- Bengali support.
- Hindi support.
- Structured purchase history.
- Better customer context.
- Advanced analytics.
- Further automation.

Deliverable: post-buildathon product roadmap.

---

# 18. DEFERRED ENHANCEMENTS

These are future requirements, not immediate priorities.

## Bengali and Hindi Support

Add multilingual support after production readiness and contest priorities are completed.

## Structured Purchase History

Support requests such as:

"Same as last week, plus 2 kg atta."

Historical purchases must be queryable through structured PostgreSQL records.

Potential fields:

- customer_id
- order_id
- product_id
- quantity
- unit_price
- transaction_date

Do not use free-form Geniffy memory as a substitute for transaction history.

---

# 19. PRODUCTION SAFETY RULES

The new agent must not perform the following without explicit approval:

- Production migrations.
- Production database mutations.
- Production deployment.
- Supabase configuration changes.
- Vercel environment changes.
- Upstash configuration changes.
- Credential rotation.
- Pull request merging.
- Destructive data operations.
- Changes that affect real customer financial records.

Read-only inspection is permitted.

Local development and testing may proceed within the existing project constraints.

---

# 20. DEVELOPMENT WORKFLOW

For every approved implementation:

1. Identify the problem.
2. Inspect the existing implementation.
3. Determine the smallest safe change.
4. Implement the change.
5. Run relevant tests.
6. Run TypeScript checks.
7. Run lint.
8. Run the build where appropriate.
9. Inspect the final diff.
10. Record results.
11. Commit changes.
12. Push changes.

After every file addition or modification, commit and push the associated work as requested, unless the user specifies otherwise.

Never commit secrets, local environment files, or generated sensitive data.

Do not push incomplete or unverified changes merely to satisfy the commit requirement.

---

# 21. REPORTING FORMAT

Every phase report must contain:

## Phase:
[Whole-number phase]

## Status:
[VERIFIED / IN PROGRESS / BLOCKED / FAILED]

## Work Completed:
- Item.
- Item.

## Files Changed:
- Path.
- Path.

## Tests:
- Command.
- Actual result.

## Git:
- Branch.
- Commit.
- Push status.

## Remaining Issues:
- Item.

## Production Impact:
[None / Read-only inspection / Approved change]

## Approval Required:
[YES / NO]

## Next Action:
[One specific next action]

---

# 22. EVIDENCE CLASSIFICATION

Use these labels consistently.

**VERIFIED:** Directly inspected or tested.

**REPORTED:** Mentioned in historical documentation but not independently checked.

**UNVERIFIED:** No sufficient evidence available.

**BLOCKED:** Cannot proceed because of missing access, dependency, or approval.

**FAILED:** Attempted and unsuccessful.

Never convert REPORTED into VERIFIED without fresh evidence.

---

# 23. FINAL SUCCESS CRITERIA

DHANDLY should only be considered ready when:

1. The application works reliably.
2. Financial records are database-backed and accurate.
3. Authentication and authorization are verified.
4. Production database state is understood.
5. Geniffy integration meets official requirements.
6. Memory persists across sessions.
7. The assistant retrieves memory before acting.
8. Repeat-order understanding works with actual historical data.
9. Customer dues and collection lists are accurate.
10. Tests pass with documented evidence.
11. Production infrastructure is verified.
12. The demonstration is reproducible.
13. Submission materials are complete.
14. Pre-existing work is disclosed accurately.

A successful build does not guarantee a competition win.

The objective is to submit a technically sound, genuinely functional, compliant product.

---

# 24. FINAL INSTRUCTION TO THE NEW ANTIGRAVITY AGENT

You are taking over DHANDLY.

Read the following files before doing any implementation:

1. `00_START_HERE.md`
2. `01_MASTER_HANDOVER.md`
3. `02_OFFICIAL_BUILDATHON_RULES.md`
4. `03_EXECUTION_ROADMAP.md`
5. `04_ANTIGRAVITY_MASTER_PROMPT.md`
6. `05_EVIDENCE_AND_SUBMISSION_CHECKLIST.md`
7. `06_CHANGELOG_AND_DECISION_LOG.md`

Then inspect the latest GitHub repository and actual production state.

Start with PHASE 1 only.

Do not immediately start coding.

Do not assume old reports are accurate.

Do not merge or deploy.

Do not execute production migrations.

Do not change production configuration.

Do not invent test results.

Prepare a complete audit and present the findings.

Wait for explicit user approval before moving into implementation.

Your responsibility is to make DHANDLY reliable, compliant, demonstrable, and ready for submission.

**END OF MASTER HANDOVER**