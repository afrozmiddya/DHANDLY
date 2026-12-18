# DHANDLY — New Agent Handover Package

## 1. Purpose

This package transfers the DHANDLY project to a new Antigravity agent.

The new agent must understand:
- The product and its original purpose.
- The official Buildathon problem statement and rules.
- The existing codebase and architecture.
- Previous implementation work.
- Verified, unverified, and blocked tasks.
- Current GitHub branch and pull request state.
- Remaining work and its correct implementation order.
- Production safety requirements.
- Submission and demonstration requirements.

The objective is to continue the existing project without losing context, repeating completed work, introducing regressions, or making unsafe production changes.

## 2. Project Links

| Resource | Link |
|---|---|
| Live application | https://dhandly.vercel.app/ |
| GitHub repository | https://github.com/afrozmiddya/DHANDLY.git |
| Buildathon brand kit | https://www.buildathon.studio1hq.com/brand-kit#deck |
| Buildathon problem statements | https://www.buildathon.studio1hq.com/problem-statements |

## 3. Immediate Instructions for the New Agent

Before modifying anything:

1. Read every document in this handover package.
2. Inspect the complete GitHub repository.
3. Fetch the latest remote branches.
4. Inspect the current branch, commit history, and pull requests.
5. Verify the latest CI results.
6. Inspect the live application.
7. Verify the actual database migration state.
8. Inspect the current Geniffy implementation.
9. Compare the implementation against the official PS-02 requirements.
10. Produce a factual status report before proposing code changes.

Do not assume that an earlier report describes the current repository state.

The repository and live services must be treated as the sources of truth for their respective states.

## 4. Current Known GitHub State

Last recorded verification: 16 December 2026.

- Default branch: `main`
- Recorded main HEAD: `2b25b64e6b217e0ad911a2d0ac6d1e7bc3e2a7c8`
- Active feature branch: `fix/p0-remediation-phase-1`
- Recorded feature branch HEAD: `085711f0e0b39a8cc3a950dc99c47ad8e0f22f91`
- Pull Request: #1
- PR status: Open and unmerged
- PR mergeability: Previously reported as mergeable
- Recorded PR changes: 93 files, approximately +18,094 / -1,236 lines

These are historical verification results, not guaranteed current values.

Fetch and verify everything again before working.

## 5. Important Project Rules

### Git discipline

- Work on the appropriate feature branch.
- Never overwrite existing work without understanding it.
- Commit and push after every file addition or modification.
- Keep commits meaningful and focused.
- Never silently merge a pull request.
- Never rewrite shared Git history without approval.

### Production safety

Do not perform any of the following without explicit user approval:

- Merge PR #1.
- Run production database migrations.
- Modify production database records.
- Change Vercel environment variables.
- Change Supabase configuration.
- Change Upstash configuration.
- Rotate production credentials.
- Deploy production changes.
- Delete production data.
- Disable security controls.

Inspection and read-only verification are permitted.

### Implementation discipline

- Do not rewrite working features unnecessarily.
- Do not introduce unnecessary dependencies.
- Do not use fake data to claim production functionality.
- Do not replace Geniffy memory with ordinary application memory.
- Do not treat PostgreSQL financial records as approximate AI-generated information.
- Do not claim a feature is complete without evidence.
- Do not silently skip failing tests.

## 6. Buildathon Target

Project: DHANDLY

Official problem statement:

**PS-02 — Digital Khata for Neighbourhood Retail**

DHANDLY must demonstrate that neighbourhood retailers can manage customer orders, credit, payments, and repeat purchases through conversational interactions.

The most important contest requirement is meaningful Geniffy integration.

The application must demonstrate:

1. Saving customer orders, payments, and promises.
2. Recalling relevant customer context before responding.
3. Correcting memory when new information arrives.
4. Maintaining isolation between shops and customers.
5. Understanding repeat-order requests.
6. Showing customer dues and payment reminders.
7. Generating daily delivery and collection lists.

Geniffy must be a core part of the product, not a decorative integration.

## 7. Important Geniffy Requirement

The official problem statement specifies:

- One Geniffy memory space per shop.
- Customers must remain separate within that shop's memory.
- Relevant memory must be retrieved before the assistant acts.
- New interactions must be saved.
- Incorrect or outdated memories must be corrected.
- Cross-session recall must be demonstrated.

Previous project reports mention customer-scoped Geniffy spaces.

The new agent must inspect the actual implementation and determine whether it satisfies the official one-space-per-shop requirement.

Do not assume the existing design is compliant.

## 8. Required Workflow

The new agent must follow this sequence:

1. Read the handover.
2. Audit the current repository.
3. Verify the live application.
4. Verify database and infrastructure state.
5. Audit Geniffy compliance.
6. Identify all remaining blockers.
7. Produce a prioritized execution plan.
8. Wait for approval before sensitive production actions.
9. Implement approved work in complete phases.
10. Run relevant tests.
11. Commit and push changes.
12. Update project documentation.
13. Verify the deployed result after approved deployment.

## 9. Reporting Requirements

Every status report must distinguish:

- VERIFIED: Directly confirmed with evidence.
- REPORTED: Mentioned in previous project documentation but not independently verified.
- UNVERIFIED: Evidence is insufficient.
- BLOCKED: Cannot proceed due to missing access, approval, or dependency.
- FAILED: A check was performed and did not pass.

Never convert an unverified claim into a verified claim.

## 10. Final Objective

Deliver a reliable, demonstrable DHANDLY implementation that:

- Meets the official Buildathon PS-02 requirements.
- Uses Geniffy meaningfully and correctly.
- Protects customer and shop data.
- Maintains accurate financial records.
- Passes technical verification.
- Has a clear live demonstration.
- Has complete submission documentation.

The priority is evidence-backed completion, not unnecessary feature expansion.

Do not promise a winning position. Focus on satisfying the judging criteria with a technically sound and convincing product.