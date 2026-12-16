# DHANDLY — EVIDENCE AND SUBMISSION CHECKLIST

Last updated: 16 December 2026

## 1. Purpose

This document tracks evidence required to establish that DHANDLY is:

- Technically functional.
- Compliant with Buildathon PS-02.
- Properly integrated with Geniffy.
- Secure enough for the intended demonstration.
- Ready for final submission.

A checkbox must not be marked complete merely because a feature exists in source code.

Every completed item must have supporting evidence.

---

# 2. Evidence Status Definitions

Use these exact statuses:

| Status | Meaning |
|---|---|
| VERIFIED | Directly tested or confirmed with evidence |
| REPORTED | Mentioned in an earlier report but not independently verified |
| UNVERIFIED | Evidence is insufficient |
| BLOCKED | Cannot verify or complete due to missing access, approval, or dependency |
| FAILED | Tested and did not pass |
| NOT APPLICABLE | Does not apply to the current implementation |

For every VERIFIED item, record:

- Verification date.
- Git commit or deployment identifier.
- Test or inspection method.
- Result.
- Evidence location.

Never mark a reported result as verified.

---

# 3. Repository Evidence

| Check | Status | Evidence |
|---|---|---|
| Latest remote branches fetched | UNVERIFIED | Record branch list |
| Main HEAD verified | UNVERIFIED | Record commit hash |
| Feature branch HEAD verified | UNVERIFIED | Record commit hash |
| Local and remote synchronization | UNVERIFIED | Git status |
| PR #1 status verified | UNVERIFIED | PR URL |
| PR diff reviewed | UNVERIFIED | Review report |
| Latest CI status verified | UNVERIFIED | CI run URL |
| No unexpected uncommitted changes | UNVERIFIED | Git status |
| No committed secrets | UNVERIFIED | Secret scan |
| README reviewed | UNVERIFIED | File review |

### Previously recorded repository information

- Main HEAD: `2b25b64e6b217e0ad911a2d0ac6d1e7bc3e2a7c8`
- Feature branch: `fix/p0-remediation-phase-1`
- Feature HEAD: `085711f0e0b39a8cc3a950dc99c47ad8e0f22f91`
- PR #1: Open and unmerged at last verification.

These are historical values. Replace them with current verification results.

---

# 4. Buildathon Eligibility Evidence

## Geniffy eligibility

| Requirement | Status | Required evidence |
|---|---|---|
| Geniffy is integrated into the actual product | UNVERIFIED | Source code and live workflow |
| Correct Geniffy SDK version | UNVERIFIED | Package and lockfile |
| One memory space per shop | UNVERIFIED | Architecture and configuration |
| Customers separated within a shop | UNVERIFIED | Memory design and tests |
| Shop-level isolation | UNVERIFIED | Multi-shop tests |
| Memory retrieved before assistant action | UNVERIFIED | Execution trace |
| New interactions saved | UNVERIFIED | Actual memory operation |
| Incorrect memories corrected | UNVERIFIED | Actual correction operation |
| Cross-session recall | UNVERIFIED | Recorded demonstration |
| Memory used in a real business workflow | UNVERIFIED | End-to-end test |
| No fake or pre-recorded memory evidence | UNVERIFIED | Demo inspection |

**Important:** Geniffy eligibility must be established before assuming the project is eligible for normal judging.

---

# 5. Geniffy Test Evidence

Use synthetic customer data.

Never use real customer financial information for the contest demonstration.

## Test 1 — Save customer context

Example:

Customer Rahim says:

"I usually order 5 kg rice and 2 kg atta."

Expected:

- Correct customer identified.
- Correct shop identified.
- Relevant context saved through Geniffy.
- Actual save result captured.
- No unrelated customer context exposed.

Status: UNVERIFIED

Evidence:
- Screenshot or execution trace.
- Memory operation result.
- Test identifier.

## Test 2 — Cross-session retrieval

Steps:

1. Create a synthetic customer.
2. Save customer context.
3. End the session.
4. Start a new session.
5. Ask for the customer's usual order.
6. Verify that the correct memory is retrieved.

Expected:

- Previous context is available.
- Correct customer is identified.
- No current-session-only shortcut is used.
- Retrieved information is relevant.

Status: UNVERIFIED

Evidence:
- Session 1 recording.
- Session 2 recording.
- Retrieval trace.

## Test 3 — Repeat-order understanding

Customer:

"Same as last week, plus 2 kg atta."

Expected:

1. Identify the customer.
2. Retrieve contextual memory.
3. Retrieve exact historical order from PostgreSQL.
4. Add the extra 2 kg atta.
5. Retrieve current prices.
6. Verify stock.
7. Calculate the order.
8. Present the result for confirmation.
9. Execute only after authorization and confirmation.

Status: UNVERIFIED

Evidence:
- Conversation transcript.
- Database order records.
- Geniffy retrieval trace.
- Transaction result.

## Test 4 — Payment correction

Initial situation:

Customer has an outstanding balance.

Customer pays part of the amount.

Expected:

- Payment is recorded in PostgreSQL.
- Customer balance is recalculated.
- Relevant memory is corrected.
- The updated balance is retrieved from PostgreSQL.
- No duplicate payment is created.

Status: UNVERIFIED

Evidence:
- Payment record.
- Before-and-after balance.
- Geniffy correction trace.

## Test 5 — Shop isolation

Create two synthetic shops.

Expected:

- Shop A cannot access Shop B's memories.
- Shop B cannot access Shop A's memories.
- Retrieval remains scoped to the correct shop.

Status: UNVERIFIED

Evidence:
- Test logs.
- Isolation test results.

## Test 6 — Customer isolation

Create two synthetic customers in one shop.

Expected:

- Customer A's context is not incorrectly returned for Customer B.
- Customer B's context is not incorrectly returned for Customer A.
- Retrieval respects customer identity.

Status: UNVERIFIED

Evidence:
- Test logs.
- Memory retrieval traces.

---

# 6. PS-02 Functional Evidence

| Feature | Status | Required evidence |
|---|---|---|
| Customer creation | UNVERIFIED | Successful test |
| Customer identification | UNVERIFIED | Conversation test |
| Conversational order creation | UNVERIFIED | End-to-end test |
| Repeat-order handling | UNVERIFIED | Repeat-order test |
| Order modification | UNVERIFIED | Updated order record |
| Partial payment | UNVERIFIED | Payment record |
| Customer outstanding balance | UNVERIFIED | Database comparison |
| Payment reminder draft | UNVERIFIED | Generated draft |
| Daily delivery list | UNVERIFIED | Real database-backed list |
| Daily collection list | UNVERIFIED | Real database-backed list |
| Memory correction | UNVERIFIED | Geniffy evidence |

---

# 7. Financial Correctness Evidence

## Customer ledger

- [ ] Customer balance matches ledger transactions.
- [ ] Partial payments reduce outstanding balances correctly.
- [ ] Full payments settle the correct invoice.
- [ ] Payment corrections update balances correctly.
- [ ] Invoice cancellation reverses the correct transaction effects.
- [ ] Duplicate payments are prevented.
- [ ] Unauthorized users cannot modify financial records.

## Orders and inventory

- [ ] Order quantities are correct.
- [ ] Prices come from authoritative database records.
- [ ] Stock is checked before execution.
- [ ] Stock updates are transactionally consistent.
- [ ] Concurrent requests do not create inconsistent orders.
- [ ] Failed transactions roll back correctly.

## Supplier and purchase operations

- [ ] Purchases are recorded correctly.
- [ ] Supplier payments are recorded correctly.
- [ ] Purchase returns are handled correctly.
- [ ] Supplier balances are consistent.

Evidence should include test output and relevant database records using synthetic data.

---

# 8. Automated Testing Evidence

Run these checks on the latest verified feature branch.

| Test | Status | Result |
|---|---|---|
| TypeScript typecheck | UNVERIFIED | Record output |
| ESLint | UNVERIFIED | Record output |
| Unit tests | UNVERIFIED | Pass/fail counts |
| Database integration tests | UNVERIFIED | Pass/fail counts |
| PostgreSQL concurrency tests | UNVERIFIED | Pass/fail counts |
| Live AI integration tests | UNVERIFIED | Pass/fail counts |
| Live Geniffy tests | UNVERIFIED | Pass/fail counts |
| Production smoke tests | UNVERIFIED | Endpoint results |
| Latest CI pipeline | UNVERIFIED | CI URL |

For skipped tests, document:

- Why they were skipped.
- Whether the dependency is unavailable.
- Whether the test needs credentials.
- Whether a separate integration environment is required.

Do not report skipped tests as passed.

---

# 9. Security Evidence

| Security check | Status | Evidence |
|---|---|---|
| Authentication verified | UNVERIFIED | Auth tests |
| Server-side authorization verified | UNVERIFIED | Permission tests |
| Shop-level data isolation | UNVERIFIED | Isolation tests |
| Customer-level memory isolation | UNVERIFIED | Geniffy tests |
| Input validation | UNVERIFIED | Validation tests |
| Request-size limits | UNVERIFIED | API tests |
| Rate limiting | UNVERIFIED | Upstash tests |
| Fail-closed behaviour | UNVERIFIED | Failure simulation |
| Secret handling | UNVERIFIED | Secret scan |
| Dependency audit | UNVERIFIED | Audit output |
| Error responses do not leak secrets | UNVERIFIED | API inspection |

Do not expose credentials in screenshots, terminal recordings, logs, or documentation.

---

# 10. Infrastructure Evidence

## Supabase

- [ ] Production project verified.
- [ ] Database connectivity verified.
- [ ] Applied migrations verified.
- [ ] Schema readiness verified.
- [ ] Important constraints verified.
- [ ] Backup configuration verified.
- [ ] Recovery capability documented.

## Vercel

- [ ] Production project verified.
- [ ] Active deployment identified.
- [ ] Deployment commit identified.
- [ ] Production environment configuration verified.
- [ ] Health endpoint checked.
- [ ] Runtime logs inspected.

## Upstash

- [ ] Production Redis configuration verified.
- [ ] Connectivity verified.
- [ ] Distributed rate limiting verified.
- [ ] Failure behaviour verified.

## Gemini

- [ ] Configuration verified.
- [ ] Connectivity verified.
- [ ] Error handling verified.

## Geniffy

- [ ] Configuration verified.
- [ ] Memory operations verified.
- [ ] Isolation verified.
- [ ] Cross-session retrieval verified.

All checks must be performed without displaying secret values.

---

# 11. Live Demo Checklist

The demonstration must be based on real application behaviour.

## Before recording

- [ ] Use synthetic shop data.
- [ ] Use synthetic customers.
- [ ] Confirm the application works.
- [ ] Confirm Geniffy connectivity.
- [ ] Confirm PostgreSQL connectivity.
- [ ] Confirm product prices and stock.
- [ ] Remove personal information from the screen.
- [ ] Hide all credentials.
- [ ] Prepare the demo customer.

## Demo sequence

### Step 1 — First order

Customer:

"Give me 5 kg rice and 2 kg atta."

Show:
- Customer identification.
- Relevant memory retrieval.
- Product lookup.
- Order calculation.
- Confirmation.
- Actual order creation.

### Step 2 — Partial payment

Customer pays part of the amount.

Show:
- Payment transaction.
- Updated customer balance.
- Memory correction.

### Step 3 — End session

Close or end the current conversation.

### Step 4 — Return

Start a new conversation.

Customer:

"Same as last time."

Show:
- Correct customer identification.
- Geniffy memory retrieval.
- Historical order retrieval from PostgreSQL.

### Step 5 — Modify order

Customer:

"Same as last time, plus 2 kg atta."

Show:
- Updated quantities.
- Current prices.
- Stock check.
- Confirmation.
- Actual order creation.

### Step 6 — Show dues

Show:
- Outstanding customer balance.
- Payment collection list.
- Delivery list.

### Step 7 — Explain memory

Explain:
- What Geniffy stores.
- What PostgreSQL stores.
- How memory is retrieved.
- How memory is corrected.
- How shops and customers are isolated.

---

# 12. Presentation Checklist

Use the official Buildathon seven-slide template.

- [ ] Slide 1 — Project introduction.
- [ ] Slide 2 — Problem.
- [ ] Slide 3 — Solution.
- [ ] Slide 4 — Architecture and workflow.
- [ ] Slide 5 — Demo.
- [ ] Slide 6 — Impact and next 30 days.
- [ ] Slide 7 — Team and closing.

Required files:

- [ ] `docs/slides.pdf`
- [ ] `docs/architecture.png`

Use accurate screenshots.

Do not show unfinished or non-functional features as completed.

Do not invent user counts, revenue, time savings, or measured impact.

---

# 13. README Checklist

The README must include:

- [ ] Project title.
- [ ] Short description.
- [ ] Problem statement.
- [ ] Solution.
- [ ] Key features.
- [ ] Technology stack.
- [ ] Architecture explanation.
- [ ] Geniffy integration explanation.
- [ ] Relevant source-file links.
- [ ] Local setup instructions.
- [ ] Environment-variable documentation.
- [ ] Testing instructions.
- [ ] Live application link.
- [ ] Demo video link.
- [ ] Presentation link.
- [ ] Team information.
- [ ] Pre-existing work disclosure.

Never include actual secrets or private environment values.

---

# 14. Official Submission Checklist

| Deliverable | Status |
|---|---|
| Working application | UNVERIFIED |
| Public GitHub repository | REPORTED |
| README | UNVERIFIED |
| Geniffy explanation | UNVERIFIED |
| Relevant source-file links | UNVERIFIED |
| Demo video | UNVERIFIED |
| Developer feedback form | UNVERIFIED |
| Seven-slide presentation | UNVERIFIED |
| Architecture diagram | UNVERIFIED |
| Pre-existing work disclosure | UNVERIFIED |
| Team registration | UNVERIFIED |
| Final submission | UNVERIFIED |

The rulebook specifies a three-minute demo video. The reviewed presentation template references a two-minute walkthrough. Confirm the correct duration with the organizer if possible.

---

# 15. Deadline Tracker

Last reviewed: 16 December 2026.

| Milestone | Date |
|---|---|
| Online submission deadline | 19 December 2026 |
| Judging | 20–22 December 2026 |
| Shortlist announcement | 23 December 2026 |
| Live final | 26 December 2026 |

Verify the latest organizer announcements before submission.

Do not wait until the final hours to test submission links.

---

# 16. Final Readiness Assessment

## GO

Use GO only when:

- Mandatory Geniffy requirements pass.
- Shop and customer isolation pass.
- Cross-session recall works.
- Core PS-02 workflows work.
- Critical financial tests pass.
- No unresolved critical security blocker exists.
- Required submission materials are complete.

## CONDITIONAL GO

Use CONDITIONAL GO when:

- Core workflows work.
- No known critical failure exists.
- Some non-critical verification remains.
- Remaining risks are explicitly documented.
- Submission eligibility has been established.

## NO-GO

Use NO-GO when:

- Mandatory Geniffy requirements fail.
- Memory isolation is broken.
- Repeat-order workflow does not work.
- Financial records are incorrect.
- Critical security problems remain.
- The application cannot be demonstrated reliably.
- Mandatory submission requirements are missing.

---

# 17. Final Evidence Register

Maintain a central evidence directory in the repository.

Suggested structure:

docs/
  evidence/
    repository/
    geniffy/
    database/
    security/
    testing/
    infrastructure/
    demo/
    submission/

Each evidence item should have:

- Unique filename.
- Date.
- Related requirement.
- Test or inspection method.
- Result.
- Relevant commit or deployment.
- Short explanation.

Do not commit:
- Credentials.
- API tokens.
- Real customer information.
- Private financial records.
- Unredacted production logs.

---

# FINAL RULE

A checkbox is not proof.

A source-code implementation is not proof that the live feature works.

A successful unit test is not proof that production infrastructure works.

A successful Geniffy API call is not proof of cross-session customer memory.

Only reproducible, relevant evidence can establish completion.