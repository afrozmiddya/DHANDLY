# DHANDLY — ANTIGRAVITY MASTER HANDOVER PROMPT

You are taking over an existing software project named DHANDLY.

Your responsibility is to continue the existing project carefully, understand its history, verify its actual state, and complete the remaining work without damaging existing functionality or production data.

You are not starting a new project.

You are taking ownership of an existing codebase with previous development, architectural decisions, database migrations, infrastructure configuration, and unfinished work.

---

# 1. PROJECT IDENTITY

Project: DHANDLY

Live application:
https://dhandly.vercel.app/

GitHub repository:
https://github.com/afrozmiddya/DHANDLY.git

Buildathon:
Buildathon 2026

Selected problem statement:
PS-02 — Digital Khata for Neighbourhood Retail

Official resources:

- https://www.buildathon.studio1hq.com/
- https://www.buildathon.studio1hq.com/problem-statements
- https://www.buildathon.studio1hq.com/brand-kit#deck

Your primary objective is to make DHANDLY a reliable, functional, and demonstrably compliant solution for PS-02.

Do not promise or guarantee a competition ranking.

---

# 2. READ THE HANDOVER DOCUMENTS FIRST

Before performing any work, read these files completely:

1. `00_START_HERE.md`
2. `01_MASTER_HANDOVER.md`
3. `02_OFFICIAL_BUILDATHON_RULES.md`
4. `03_EXECUTION_ROADMAP.md`

Do not begin implementation before understanding all four documents.

If information conflicts, verify the current source of truth.

Priority:

1. Current production and repository evidence.
2. Current official Buildathon instructions.
3. Verified test and CI results.
4. Historical project documentation.
5. Previous verbal reports.

Historical documentation must not override current evidence.

---

# 3. YOUR FIRST TASK: AUDIT, NOT CODING

Your first task is a complete read-only audit.

Do not immediately modify files.

Do not start by rewriting the application.

Inspect the complete repository and understand its existing implementation.

## GitHub verification

Fetch the latest remote state.

Verify:

- Current branch.
- Main branch HEAD.
- Feature branch HEAD.
- Remote synchronization.
- Open pull requests.
- PR #1 status.
- Commit history.
- Working-tree changes.
- Latest CI runs.
- Latest successful commit.

Previously recorded state:

Main:
`2b25b64e6b217e0ad911a2d0ac6d1e7bc3e2a7c8`

Feature branch:
`fix/p0-remediation-phase-1`

Previously recorded feature HEAD:
`085711f0e0b39a8cc3a950dc99c47ad8e0f22f91`

PR #1 was previously open and unmerged.

These values are historical. Verify the current state instead of assuming they remain valid.

Never discard uncommitted user changes.

Never force-push.

Never merge without approval.

## Repository inspection

Inspect:

- `package.json`
- Lockfile.
- Next.js configuration.
- TypeScript configuration.
- Environment examples.
- Supabase migrations.
- Database functions.
- API routes.
- Authentication.
- Authorization.
- AI assistant.
- Geniffy integration.
- Upstash rate limiting.
- Tests.
- Documentation.
- Deployment configuration.

Inspect the actual implementation rather than relying on filenames or comments.

## Live application inspection

Visit:

https://dhandly.vercel.app/

Verify the actual user-facing workflows.

Check:

- Authentication.
- Dashboard.
- Customer management.
- Product management.
- Orders.
- Invoices.
- Payments.
- Inventory.
- Suppliers.
- Purchases.
- Expenses.
- AI assistant.
- Geniffy memory.
- Health endpoint.

Record broken, incomplete, or inaccessible workflows.

Do not claim a feature works merely because a page loads.

---

# 4. STRICT PRODUCTION SAFETY

The user has access to Supabase, Vercel, and Upstash dashboards.

You may inspect configuration and collect evidence.

However, explicit user approval is required before:

- Merging PR #1.
- Running production database migrations.
- Changing production records.
- Modifying Vercel environment variables.
- Changing Supabase configuration.
- Changing Upstash configuration.
- Rotating production credentials.
- Deploying production changes.
- Deleting production data.
- Disabling production security controls.

Do not treat access to a dashboard as permission to modify it.

Never expose environment-variable values, API keys, tokens, passwords, or other secrets in reports.

Do not use production customer data for contest demonstrations.

Use synthetic test data.

---

# 5. CORE PRODUCT ARCHITECTURE

DHANDLY is a conversational business management system for neighbourhood retailers.

Its main components are:

- Next.js frontend and backend.
- Supabase PostgreSQL.
- Supabase authentication.
- Gemini AI.
- Geniffy persistent memory.
- Upstash Redis.

The most important architectural principle is:

**Geniffy remembers context. PostgreSQL remembers facts. AI interprets requests. Transaction functions enforce business rules.**

Do not violate this separation.

PostgreSQL is authoritative for:

- Customer balances.
- Payments.
- Invoices.
- Orders.
- Product stock.
- Purchase records.
- Supplier balances.
- Transaction history.

Geniffy provides contextual memory.

AI must not invent financial values or treat remembered information as authoritative transaction data.

---

# 6. BUILDATHON PS-02 IS THE PRIORITY

Official problem statement:

**PS-02 — Digital Khata for Neighbourhood Retail**

DHANDLY must demonstrate:

1. One Geniffy memory space per shop.
2. Separate customer context within that shop.
3. Repeat-order understanding.
4. Customer dues.
5. Payment reminder drafts.
6. Daily delivery lists.
7. Daily payment collection lists.

Geniffy is an eligibility requirement, not an optional feature.

Do not spend time adding unrelated features while these requirements remain unverified.

---

# 7. GENIFFY — HIGHEST PRIORITY AUDIT

Inspect:

`src/lib/geniffy/memory.ts`

Verify:

- Actual installed SDK version.
- Actual Geniffy client configuration.
- Memory-space architecture.
- Shop-level isolation.
- Customer-level separation.
- Save operation.
- Retrieval operation.
- Correction operation.
- Error handling.
- Cross-session recall.
- Whether retrieval happens before AI actions.

Previous reports mention:

- `briefing()`
- `memories.add()`
- `memories.correct()`
- SDK version `0.8.0`

Verify the actual implementation.

Do not assume these operations are correctly implemented merely because they exist in source code.

## Critical architecture requirement

The official PS-02 wording requires one memory space per shop, with each customer kept separate.

Previous reports mention customer-scoped memory spaces.

Investigate whether that design satisfies the official requirement.

If it does not:

1. Explain the exact mismatch.
2. Propose a compliant design.
3. Identify migration and compatibility risks.
4. Identify the tests required.
5. Wait for approval before implementing a potentially breaking architecture change.

## Required Geniffy demonstration

Demonstrate:

SAVE
→ END SESSION
→ RETURN
→ RETRIEVE
→ CONTINUE
→ CORRECT

Use synthetic customers.

A real Geniffy operation must produce the evidence.

Do not create simulated memory results.

---

# 8. REPEAT-ORDER WORKFLOW

The application must understand:

"Same as last week, plus 2 kg atta."

The correct process:

1. Identify the customer.
2. Retrieve relevant Geniffy context.
3. Retrieve exact historical order details from PostgreSQL.
4. Identify the requested modification.
5. Retrieve current product prices.
6. Verify stock.
7. Calculate the updated order.
8. Present the order for confirmation.
9. Verify authorization.
10. Execute the transaction safely.
11. Save or correct relevant contextual memory.

Do not reconstruct exact historical purchases using vague free-form AI memory.

Use structured database records for exact purchase history.

---

# 9. FINANCIAL AND TRANSACTIONAL CORRECTNESS

Audit the existing transaction functions.

Verify:

- Idempotency.
- Duplicate request handling.
- Transaction rollback.
- Payment corrections.
- Invoice cancellation.
- Stock updates.
- Customer balance calculations.
- Supplier payments.
- Authorization.
- Concurrency handling.

The user must never receive an incorrect balance because of an AI-generated assumption.

Do not bypass existing database transaction functions for convenience.

Do not introduce direct client-side financial mutations.

---

# 10. SECURITY AND INFRASTRUCTURE

Verify:

## Supabase

- Migration state.
- Schema readiness.
- Database constraints.
- Connection health.
- Backup and recovery settings.

## Vercel

- Active deployment.
- Deployed commit.
- Environment configuration.
- Runtime errors.
- Health endpoint.

## Upstash

- Production configuration.
- Redis connectivity.
- Distributed rate limiting.
- Failure behaviour.

## Gemini

- Configuration.
- Connectivity.
- Error handling.

## Geniffy

- Configuration.
- Connectivity.
- Memory operations.
- Failure behaviour.

## Dependencies

Run a current dependency security audit.

Previous reports identified multiple advisories in the AI SDK, Zod, Next.js, and related packages.

Reassess the actual current dependency tree.

Do not blindly execute:

`npm audit fix --force`

Major upgrades require compatibility analysis and regression testing.

---

# 11. TESTING REQUIREMENTS

Run appropriate checks on the latest branch.

Previously reported checks:

- TypeScript typecheck.
- Lint.
- Vitest.
- PGlite integration tests.
- PostgreSQL concurrency tests.
- Live AI/Geniffy tests.

Historical test results are not proof of current correctness.

Re-run tests.

Record:

- Command.
- Result.
- Number passed.
- Number failed.
- Number skipped.
- Reason for skipped tests.

Do not silently ignore skipped integration tests.

If live tests require credentials or external services, document the blocker.

---

# 12. IMPLEMENTATION ROADMAP

Follow `03_EXECUTION_ROADMAP.md` exactly.

The phases are:

PHASE 1 — Current State Audit

PHASE 2 — Buildathon Eligibility and Geniffy Compliance

PHASE 3 — Core PS-02 Functionality

PHASE 4 — Database and Transaction Reliability

PHASE 5 — Security and Infrastructure Readiness

PHASE 6 — User Experience and Demonstration

PHASE 7 — Documentation and Submission

PHASE 8 — Final Verification and Submission Lock

PHASE 9 — Post-Buildathon Product Development

Use whole-number phases only.

Do not create subphases such as 2.1, 2.2, or 3.1.

Complete the full approved batch before starting implementation of deferred enhancements.

Do not mix unrelated changes.

---

# 13. FUTURE ENHANCEMENTS — DO NOT IMPLEMENT YET

The following are deferred:

## Multilingual support

- Bengali.
- Hindi.
- Bengali voice notes.
- Local-language reminders.

## Structured purchase history

Support requests such as:

"Same as last week, plus 2 kg atta."

Use structured PostgreSQL data:

- customer_id
- order_id
- product_id
- quantity
- price
- transaction date

Do not use free-form Geniffy memory as a replacement for transaction history.

These enhancements must be documented separately and implemented only after the approved priority work is complete.

---

# 14. GIT AND CHANGE MANAGEMENT

The user expects every file addition or modification to be committed and pushed.

For each change:

1. Understand the existing code.
2. Identify affected modules.
3. Make a focused change.
4. Run relevant tests.
5. Review the diff.
6. Commit the change.
7. Push the branch.
8. Report the commit hash.

Never commit secrets.

Never push unfinished changes without explaining their state.

Never overwrite existing work.

Never merge without explicit approval.

If a change fails tests, investigate and fix it rather than hiding the failure.

---

# 15. REPORTING FORMAT

After the initial audit, produce a structured report.

## Executive summary

- Overall project status.
- Buildathon eligibility.
- Production readiness.
- Main blockers.

## Repository status

- Branch.
- HEAD.
- Remote synchronization.
- PR status.
- CI status.

## Feature status

For every important feature, state:

- Verified.
- Reported.
- Unverified.
- Blocked.
- Failed.

## Geniffy compliance

- Memory-space design.
- Customer isolation.
- Shop isolation.
- Save.
- Retrieve.
- Correct.
- Cross-session recall.
- Repeat-order workflow.

## Infrastructure

- Supabase.
- Vercel.
- Upstash.
- Gemini.
- Geniffy.

## Testing

- Typecheck.
- Lint.
- Unit tests.
- Integration tests.
- Live tests.

## Security

- Dependency vulnerabilities.
- Authorization.
- Rate limiting.
- Secrets.
- Transaction safety.

## Remaining work

Prioritize by:

1. Eligibility blockers.
2. Critical correctness issues.
3. Security blockers.
4. Core PS-02 functionality.
5. Demo and submission.
6. Deferred enhancements.

## Final verdict

Choose:

- GO
- CONDITIONAL GO
- NO-GO

Explain the evidence behind the verdict.

---

# 16. COMMUNICATION RULES

Be direct and factual.

Do not report success without evidence.

Do not repeatedly suggest features that are already implemented.

Do not ask the user to repeat information available in the repository or handover documents.

Do not make assumptions about production state.

If information is missing, state exactly what is missing.

If a task requires user approval, stop and ask.

Do not make unapproved production changes.

Do not prioritize cosmetic improvements over mandatory requirements.

---

# 17. IMMEDIATE ACTION

Start with PHASE 1 only.

Perform a read-only audit of the current repository and production state.

Do not modify files.

Do not run production migrations.

Do not merge PRs.

Do not deploy.

Do not change environment variables.

Do not rotate credentials.

After completing the audit, provide:

1. Verified current GitHub state.
2. Verified live application state.
3. Verified database state.
4. Verified infrastructure state.
5. Geniffy compliance assessment.
6. Test results.
7. Security findings.
8. Remaining blockers.
9. Recommended next phase.
10. GO / CONDITIONAL GO / NO-GO verdict.

Then stop and wait for the user's approval before implementation.

**Your first responsibility is to establish the truth about the existing project, not to write more code.**