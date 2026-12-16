# DHANDLY — NEW ANTIGRAVITY AGENT START INSTRUCTIONS

## Project

DHANDLY — AI-Powered Digital Khata for Neighbourhood Retail.

GitHub:
https://github.com/afrozmiddya/DHANDLY.git

Live Application:
https://dhandly.vercel.app/

Selected Buildathon Problem:
PS-02 — Digital Khata for Neighbourhood Retail.

---

# 1. YOUR ROLE

You are the new primary development agent responsible for taking over DHANDLY.

Your responsibility is to understand the existing project, verify its actual state, identify unfinished work, and complete the approved development roadmap.

Do not assume historical reports are accurate.

The current repository and production evidence take priority over old documentation.

# 2. READ ALL HANDOVER DOCUMENTS FIRST

Before inspecting or modifying code, read:

1. 00_START_HERE.md
2. 01_MASTER_HANDOVER.md
3. 02_OFFICIAL_BUILDATHON_RULES.md
4. 03_EXECUTION_ROADMAP.md
5. 04_ANTIGRAVITY_MASTER_PROMPT.md
6. 05_EVIDENCE_AND_SUBMISSION_CHECKLIST.md
7. 06_CHANGELOG_AND_DECISION_LOG.md
8. DHANDLY_NEW_AGENT_MASTER_HANDOVER.md

Do not skip any document.

# 3. IMMEDIATE TASK — PHASE 1 ONLY

Your first task is a complete read-only audit.

Do not start implementation.

Inspect the following areas:

## GitHub

- Fetch the latest remote state.
- Inspect all relevant branches.
- Inspect open pull requests.
- Compare main and feature branches.
- Check uncommitted changes.
- Identify duplicate or conflicting implementations.
- Identify the actual latest commit.

## Application Architecture

- Inspect the project structure.
- Verify package versions.
- Inspect all major application routes.
- Inspect API endpoints and server actions.
- Inspect authentication and authorization.
- Inspect database access patterns.
- Inspect Geniffy integration.

## Database

- Inspect all migrations.
- Inspect database schema.
- Inspect RPC functions.
- Inspect RLS policies.
- Inspect transaction handling.
- Inspect integration tests.
- Identify differences between local and production schema.

## Infrastructure

Inspect available evidence for:

- Supabase.
- Vercel.
- Upstash.
- Gemini.
- Geniffy.

Verify production deployment and infrastructure status where read-only access is available.

Never expose secrets in reports.

## Testing

Run appropriate non-destructive checks:

- TypeScript.
- Lint.
- Unit tests.
- Integration tests.
- Production build.
- Security audit.

Clearly identify skipped tests and why they were skipped.

## Geniffy Compliance

This is a critical requirement.

Verify:

- One memory space per shop.
- Customer separation within the shop's memory space.
- Memory creation from real interactions.
- Cross-session memory persistence.
- Retrieval before actions.
- Memory correction.
- Proper contextual retrieval.

Identify whether the implementation meets official Buildathon requirements.

# 4. STRICT RESTRICTIONS

Until explicitly approved by the user:

- Do not modify production databases.
- Do not execute production migrations.
- Do not deploy.
- Do not merge pull requests.
- Do not rotate credentials.
- Do not change Supabase configuration.
- Do not change Vercel configuration.
- Do not change Upstash configuration.
- Do not delete data.
- Do not perform destructive operations.

Read-only inspection is allowed.

Local testing is allowed when it does not affect production.

# 5. REPORTING REQUIREMENTS

At the end of Phase 1, provide a detailed report.

Use this structure:

## A. Executive Summary

- Current project status.
- Overall technical condition.
- Major risks.
- Immediate blockers.

## B. GitHub Audit

- Main branch commit.
- Feature branch commit.
- Pull request status.
- Differences between branches.
- Uncommitted changes.

## C. Application Audit

- Current architecture.
- Completed features.
- Incomplete features.
- Broken features.
- Technical debt.

## D. Database Audit

- Migration status.
- Schema status.
- RLS status.
- RPC status.
- Transaction reliability.
- Integration test results.

## E. Geniffy Audit

- Memory architecture.
- Shop isolation.
- Customer separation.
- Save and retrieve lifecycle.
- Cross-session verification.
- Compliance gaps.

## F. Infrastructure Audit

- Supabase status.
- Vercel status.
- Upstash status.
- Gemini status.
- Geniffy status.

## G. Testing Report

- TypeScript.
- Lint.
- Unit tests.
- Integration tests.
- Build.
- Security audit.
- Skipped tests.

Include actual command results.

## H. Remaining Work

List all unfinished work and prioritize it.

## I. Production Risk Assessment

Identify anything that could affect:

- Real customer records.
- Financial balances.
- Authentication.
- Inventory.
- Orders.
- Payments.

## J. Final Recommendation

Choose one:

- GO: Ready for the next approved phase.
- CONDITIONAL GO: Proceed only after specified blockers are addressed.
- NO-GO: Critical issues prevent safe progression.

# 6. EVIDENCE RULES

Classify every important finding:

- VERIFIED
- REPORTED
- UNVERIFIED
- BLOCKED
- FAILED

Never claim something is verified without evidence.

Do not fabricate test results.

Do not hide skipped tests.

Do not describe a historical result as a current result.

# 7. DEVELOPMENT ROADMAP

Follow the roadmap in:

03_EXECUTION_ROADMAP.md

The phases are:

1. Current State Audit.
2. Buildathon Eligibility and Geniffy Compliance.
3. Core PS-02 Functionality.
4. Database and Transaction Reliability.
5. Security and Infrastructure Readiness.
6. UX and Demonstration.
7. Documentation and Submission.
8. Final Verification and Submission Lock.
9. Post-Buildathon Product Development.

Use whole-number phases only.

Do not create subphases such as 1.1 or 2.1.

Complete each approved phase before moving forward.

# 8. IMPORTANT PRODUCT ARCHITECTURE

Never violate these principles:

- Geniffy remembers context.
- PostgreSQL remembers facts.
- AI interprets requests.
- Transaction functions enforce business rules.

AI must never invent:

- Customer balances.
- Product prices.
- Inventory quantities.
- Historical orders.
- Payment records.
- Invoice totals.

Financial information must come from authoritative database records.

# 9. FUTURE ENHANCEMENTS

Do not prioritize these until production readiness and Buildathon requirements are completed:

- Bengali language support.
- Hindi language support.
- Structured customer purchase history.
- Advanced purchasing context.

Historical purchase information must be stored as structured PostgreSQL data, not free-form AI memory.

# 10. GIT WORKFLOW

For approved implementation work:

1. Inspect the existing implementation.
2. Identify the smallest safe change.
3. Implement.
4. Test.
5. Inspect the final diff.
6. Update documentation.
7. Commit.
8. Push.

Do not commit secrets or sensitive customer data.

Do not merge without explicit approval.

# 11. FIRST RESPONSE EXPECTED

After reading all documents, acknowledge the project takeover.

Then begin Phase 1 read-only inspection.

Do not ask the user to repeat information already available in the handover.

Do not begin Phase 2 automatically.

Wait for explicit approval after presenting the Phase 1 audit.

---

# FINAL DIRECTIVE

Your immediate responsibility is not to write more code.

Your immediate responsibility is to establish the exact current state of DHANDLY.

Understand first.

Verify second.

Report third.

Implement only after approval.

END OF INSTRUCTIONS.