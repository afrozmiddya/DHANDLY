# DHANDLY — EXECUTION ROADMAP

Last updated: 16 December 2026

## 1. Objective

Complete DHANDLY for Buildathon 2026 PS-02 while protecting existing functionality and production data.

Primary objectives:

1. Satisfy mandatory Geniffy eligibility requirements.
2. Demonstrate the complete customer-memory workflow.
3. Verify financial and transactional correctness.
4. Complete production-readiness checks.
5. Prepare the final submission.
6. Prepare for the live demonstration.

## 2. Execution Rules

The following rules apply to every phase.

### Implementation discipline

- Audit before modifying.
- Reuse existing functionality where possible.
- Do not rewrite working modules unnecessarily.
- Do not introduce features outside the approved scope.
- Do not claim completion without test evidence.
- Do not skip failing tests.
- Do not hide errors through broad exception handling.

### Git discipline

- Work on the appropriate feature branch.
- Commit and push after every file addition or modification.
- Use meaningful commit messages.
- Keep changes focused.
- Update relevant documentation.
- Never merge PR #1 without explicit approval.

### Production safety

The following require explicit user approval:

- Production database migrations.
- Production data modifications.
- Vercel environment changes.
- Supabase configuration changes.
- Upstash configuration changes.
- Credential rotation.
- Production deployments.
- PR merging.

Read-only inspection and verification are allowed.

### Reporting

Every phase must produce:

- Work completed.
- Files changed.
- Tests executed.
- Test results.
- Git commit hash.
- Push status.
- Remaining issues.
- Evidence.

Use these status labels:

- VERIFIED
- REPORTED
- UNVERIFIED
- BLOCKED
- FAILED

---

# PHASE 1 — CURRENT STATE AUDIT

## Objective

Establish the actual current state of the repository, live application, database, infrastructure, and Geniffy integration.

Do not implement new features during this phase.

## Tasks

### Repository audit

- Fetch all remote branches.
- Check current local branch.
- Check current HEAD.
- Check `origin/main`.
- Check `origin/fix/p0-remediation-phase-1`.
- Inspect PR #1.
- Inspect commit history.
- Inspect uncommitted changes.
- Verify whether local and remote branches are synchronized.
- Inspect the latest CI run.
- Identify stale or contradictory documentation.

### Application audit

- Inspect the live application.
- Check the main user workflows.
- Inspect all API routes.
- Check application health.
- Inspect deployment status.
- Identify runtime errors.
- Identify broken or incomplete pages.

### Database audit

- Inspect migration files.
- Verify applied production migrations.
- Compare production schema with the latest branch.
- Verify schema readiness.
- Inspect important constraints.
- Verify database backup and recovery configuration.

### Infrastructure audit

- Verify Vercel deployment configuration.
- Verify Supabase connectivity.
- Verify Upstash connectivity.
- Verify Gemini connectivity.
- Verify Geniffy connectivity.
- Inspect environment-variable names and configuration status without printing secret values.

### Geniffy audit

- Inspect `src/lib/geniffy/memory.ts`.
- Verify SDK version.
- Identify memory-space architecture.
- Verify shop isolation.
- Verify customer separation.
- Inspect save, retrieval, and correction workflows.
- Identify whether memory is retrieved before AI actions.

### Security audit

- Run dependency vulnerability checks.
- Inspect authentication and authorization.
- Inspect rate limiting.
- Inspect transaction safety.
- Inspect secret handling.
- Inspect input validation.

## Deliverables

1. Repository audit report.
2. Application audit report.
3. Database readiness report.
4. Infrastructure report.
5. Geniffy compliance report.
6. Security findings.
7. Prioritized blockers.

## Exit criteria

- Current Git state verified.
- Actual production state documented.
- Geniffy compliance gaps identified.
- All major uncertainties recorded.
- No unapproved production changes made.

---

# PHASE 2 — BUILDATHON ELIGIBILITY AND GENIFFY COMPLIANCE

## Objective

Ensure DHANDLY satisfies the mandatory Geniffy requirements of PS-02.

This phase has the highest contest priority.

## Tasks

### Memory architecture

- Verify one Geniffy memory space per shop.
- Verify customer separation within each shop.
- Verify tenant isolation.
- Verify customer-specific retrieval.
- Prevent cross-shop memory leakage.
- Prevent cross-customer memory leakage.

### Memory lifecycle

Verify the complete lifecycle:

1. Receive a real customer interaction.
2. Retrieve relevant memory.
3. Interpret the request.
4. Perform the appropriate business workflow.
5. Save relevant new memory.
6. Correct outdated or incorrect memory.

### Cross-session recall

- Save a customer interaction.
- End the current session.
- Start a new session.
- Retrieve the correct memory.
- Continue the workflow using that memory.

### Repeat-order understanding

Test:

"Same as last week, plus 2 kg atta."

The system must:

- Identify the correct customer.
- Retrieve relevant context.
- Retrieve exact historical order data from PostgreSQL.
- Add the requested quantity.
- Check current prices and stock.
- Present the order for confirmation.
- Create the transaction only after authorization and confirmation.

### Memory correction

Test:

- A payment promise being fulfilled.
- A payment amount changing.
- An order being modified.
- Incorrect customer information being corrected.

Ensure corrections target the correct shop and customer.

## Deliverables

- Geniffy architecture report.
- Memory isolation tests.
- Save/retrieve/correct evidence.
- Cross-session demonstration.
- Repeat-order test evidence.
- Geniffy compliance verdict.

## Exit criteria

- All mandatory Geniffy workflows work.
- Memory isolation is verified.
- Cross-session recall is demonstrated.
- No fake memory operations.
- PS-02 memory requirements are satisfied.

If the existing implementation is non-compliant, stop and report the issue before making architectural changes.

---

# PHASE 3 — CORE PS-02 FUNCTIONALITY

## Objective

Verify and complete the essential Digital Khata workflows.

Avoid building unrelated features.

## Tasks

### Customer management

- Create customer.
- Find customer.
- Update customer.
- View customer history.
- View outstanding balance.

### Order management

- Create conversational order.
- Add products.
- Modify quantities.
- Remove items.
- Reconstruct a previous order.
- Support repeat-order modifications.

### Payments and dues

- Record full payment.
- Record partial payment.
- Calculate outstanding balance.
- Correct payment records.
- Prepare payment reminder drafts.

### Daily operations

- Generate daily delivery list.
- Generate payment collection list.
- Display relevant outstanding amounts.
- Verify that lists reflect actual database records.

### Business safety

- Verify permissions before execution.
- Verify customer identity.
- Check product availability.
- Use authoritative database prices.
- Require confirmation for sensitive or irreversible operations.
- Prevent duplicate transaction execution.

## Deliverables

- Feature verification report.
- Functional test results.
- Repeat-order workflow evidence.
- Payment and dues evidence.
- Daily delivery and collection evidence.

## Exit criteria

- Mandatory PS-02 features work.
- Financial values match PostgreSQL.
- No duplicate transactions.
- No unauthorized operations.
- Critical user workflows pass.

---

# PHASE 4 — DATABASE AND TRANSACTION RELIABILITY

## Objective

Ensure business transactions are consistent, safe, and recoverable.

## Tasks

### Database integrity

- Verify all required migrations.
- Verify foreign-key constraints.
- Verify unique constraints.
- Verify important indexes.
- Verify transaction functions.
- Verify customer balance calculations.
- Verify stock updates.
- Verify invoice totals.

### Transaction safety

Test:

- Duplicate request handling.
- Idempotency.
- Concurrent payment requests.
- Concurrent order updates.
- Invoice cancellation.
- Payment correction.
- Stock adjustment.
- Supplier payment.
- Failed transaction rollback.

### Authorization

Verify:

- Owner permissions.
- Manager permissions.
- Staff permissions.
- Shop-level isolation.
- Server-side authorization.
- Database-level enforcement where applicable.

### Recovery

Inspect:

- Database backup status.
- Point-in-time recovery availability.
- Recovery procedure.
- Migration rollback strategy.

## Deliverables

- Database integrity report.
- Transaction test results.
- Authorization test results.
- Backup and recovery report.

## Exit criteria

- Critical transaction tests pass.
- Financial integrity is maintained.
- Authorization boundaries are verified.
- Recovery configuration is documented.

Do not run production migrations or alter production records without explicit approval.

---

# PHASE 5 — SECURITY AND INFRASTRUCTURE READINESS

## Objective

Resolve critical security and infrastructure blockers before public demonstration.

## Tasks

### Application security

- Review authentication.
- Review authorization.
- Review API input validation.
- Review request-size limits.
- Review rate limiting.
- Review error handling.
- Review sensitive information exposure.
- Review secret management.

### Dependency security

- Run the latest dependency audit.
- Identify vulnerable production dependencies.
- Assess whether vulnerabilities affect reachable application paths.
- Review upgrade compatibility.
- Prepare isolated dependency updates if necessary.

Do not blindly run `npm audit fix --force`.

### Infrastructure

Verify:

- Vercel production deployment.
- Supabase connection.
- Database schema readiness.
- Upstash Redis connection.
- Gemini configuration.
- Geniffy configuration.
- Production URL configuration.

### Monitoring

- Verify health endpoint.
- Verify error logging.
- Verify service failure behaviour.
- Verify readiness checks.
- Verify rate-limit failure behaviour.

## Deliverables

- Security audit.
- Dependency audit.
- Infrastructure readiness report.
- Environment configuration report.
- Production risk assessment.

## Exit criteria

- No unresolved critical security blocker.
- Critical service dependencies verified.
- Health checks reflect actual service readiness.
- No secrets exposed.
- Production readiness decision documented.

---

# PHASE 6 — USER EXPERIENCE AND DEMONSTRATION

## Objective

Make the application easy to demonstrate to judges and understandable to neighbourhood shopkeepers.

## Tasks

### User experience

- Inspect the primary user journey.
- Remove confusing interactions.
- Improve important error messages.
- Verify mobile responsiveness.
- Verify loading states.
- Verify empty states.
- Verify confirmation messages.
- Verify customer balance visibility.

### Demo preparation

Prepare synthetic test data.

Create a repeatable demonstration covering:

1. Customer order.
2. Partial payment.
3. Memory saving.
4. Session change.
5. Repeat-order request.
6. Memory retrieval.
7. Order modification.
8. Payment correction.
9. Updated customer balance.

### Live demonstration readiness

- Verify the application can restart.
- Verify new memories can be added live.
- Verify the workflow does not rely on pre-recorded results.
- Prepare a backup demo video.

## Deliverables

- Demo scenario.
- Synthetic test dataset.
- Screenshots.
- Demo recording.
- Live demo checklist.

## Exit criteria

- Complete demo works reliably.
- Judges can observe actual Geniffy behaviour.
- Financial records are correct.
- The demonstration is reproducible.

---

# PHASE 7 — DOCUMENTATION AND SUBMISSION

## Objective

Prepare all required Buildathon submission materials.

## Tasks

### Repository

Update README with:

- Project overview.
- Problem statement.
- Solution.
- Features.
- Architecture.
- Technology stack.
- Geniffy integration.
- Relevant source-file links.
- Local setup.
- Environment variables.
- Testing instructions.
- Demo URL.
- Video URL.
- Team details.

### Architecture documentation

Prepare:

- `docs/architecture.png`
- `docs/slides.pdf`

### Presentation

Use the official seven-slide Buildathon template.

Slides:

1. Project introduction.
2. Problem.
3. Solution.
4. Architecture and workflow.
5. Demo.
6. Impact and next 30 days.
7. Team and closing.

### Video

Prepare the rulebook-specified three-minute walkthrough unless the organizer confirms another duration.

### Compliance

- Disclose pre-existing work.
- Verify team registration.
- Verify Geniffy integration documentation.
- Complete the developer feedback form.
- Check every submission link.

## Deliverables

- Updated README.
- Architecture diagram.
- Seven-slide presentation.
- PDF presentation.
- Demo video.
- Submission checklist.

## Exit criteria

- All required submission materials exist.
- Links work.
- Geniffy integration is documented.
- Pre-existing work is disclosed.
- Submission is complete before the deadline.

---

# PHASE 8 — FINAL VERIFICATION AND SUBMISSION LOCK

## Objective

Freeze the verified submission version and ensure it is ready for judging.

## Tasks

- Verify final Git commit.
- Verify final branch state.
- Verify CI.
- Verify production deployment.
- Verify core application workflows.
- Verify Geniffy save/retrieve/correct.
- Verify cross-session recall.
- Verify repeat-order behaviour.
- Verify customer dues.
- Verify delivery and collection lists.
- Verify presentation links.
- Verify demo video.
- Verify README.
- Verify team and submission details.

### Final checks

Perform a clean test run.

Do not introduce unrelated features at this stage.

Do not make risky dependency upgrades immediately before submission without a strong reason and complete regression verification.

## Deliverables

- Final verification report.
- Final commit hash.
- Final submission links.
- Final GO/NO-GO decision.

## Exit criteria

All mandatory eligibility requirements pass and the submission is ready.

---

# PHASE 9 — POST-BUILDATHON PRODUCT DEVELOPMENT

This phase is intentionally separate from the immediate contest work.

Do not start it before completing the earlier phases and obtaining approval.

## Future enhancements

### Multilingual support

- English.
- Bengali.
- Hindi.
- Bengali voice-note support.
- Local-language reminders.

### Structured purchase history

Support requests such as:

"Same as last week, plus 2 kg atta."

Use structured transaction data:

- customer_id
- order_id
- product_id
- quantity
- price
- transaction date

Use Geniffy for contextual memory, not as a replacement for the transaction database.

### Additional product improvements

Consider only after reviewing real user needs:

- Improved business analytics.
- Advanced inventory forecasting.
- Supplier insights.
- More detailed reporting.
- Additional business integrations.

## Exit criteria

Each future enhancement requires:
- Defined user problem.
- Approved scope.
- Technical design.
- Test plan.
- Implementation.
- Documentation.
- Commit and push.

---

# FINAL EXECUTION PRIORITY

The correct order is:

1. Current state audit.
2. Buildathon eligibility and Geniffy compliance.
3. Core PS-02 functionality.
4. Database and transaction reliability.
5. Security and infrastructure readiness.
6. User experience and demonstration.
7. Documentation and submission.
8. Final verification and submission lock.
9. Post-Buildathon product development.

Do not skip phases simply to add more features.

Do not start future enhancements while mandatory eligibility requirements remain unresolved.

**The objective is a verified, reliable, eligible submission — not the largest possible feature list.**