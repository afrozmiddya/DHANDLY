# BUILDATHON 2026 — OFFICIAL RULES AND REQUIREMENTS

Last reviewed: 16 December 2026

## 1. Official Resources

| Resource | URL |
|---|---|
| Main Buildathon website | https://www.buildathon.studio1hq.com/ |
| Problem statements | https://www.buildathon.studio1hq.com/problem-statements |
| Brand kit and presentation | https://www.buildathon.studio1hq.com/brand-kit#deck |
| Presentation PDF template | https://www.buildathon.studio1hq.com/brand-kit/Buildathon-2026-Presentation-Template.pdf |
| Presentation PPTX template | https://www.buildathon.studio1hq.com/brand-kit/Buildathon-2026-Presentation-Template.pptx |

Official materials reviewed:
- Buildathon problem statement page.
- Buildathon rulebook.
- Buildathon brand kit.
- Official presentation template.

If the organizer publishes updated instructions, the latest official instructions take priority.

---

## 2. DHANDLY's Selected Problem Statement

**PS-02 — Digital Khata for Neighbourhood Retail**

### Problem description

Neighbourhood retailers frequently manage business operations through:
- WhatsApp orders.
- Handwritten customer khatas.
- Informal payment promises.
- Manual calculations.
- Unstructured customer histories.

This creates problems with tracking orders, customer credit, payment collection, and repeat purchases.

### Intended users

- Kirana shops.
- Burrabazar wholesalers.
- Neighbourhood retailers.
- Home kitchens.

### DHANDLY's proposed solution

DHANDLY provides a conversational business management system that records transactions, maintains customer balances, and recalls relevant customer context.

The system combines Geniffy memory with PostgreSQL-backed business records.

---

## 3. Official Must-Have Requirements

The following requirements are central to PS-02.

### Requirement 1 — Shop-level memory isolation

There must be one Geniffy memory space per shop.

Customers must remain separate within that shop's memory.

The implementation must prevent:
- One shop accessing another shop's memories.
- One customer receiving another customer's personal context.
- Unrelated customer memories being mixed during retrieval.

The new agent must inspect the existing architecture and verify compliance.

### Requirement 2 — Repeat-order understanding

The application must understand requests such as:

"Same as last week, plus 2 kg atta."

The system must retrieve the relevant customer context and understand the requested modification.

For exact previous quantities, product identities, and prices, the system should query the authoritative transaction database.

It must not invent an earlier order from incomplete memory.

### Requirement 3 — Customer dues and reminders

The system must:
- Track outstanding dues per customer.
- Display customer balances.
- Prepare payment reminder drafts.
- Avoid sending reminders without appropriate authorization.

### Requirement 4 — Daily business lists

The system must provide:
- Daily delivery lists.
- Daily payment collection lists.
- Relevant customer information.
- Outstanding amounts.

The information must be grounded in actual business records.

---

## 4. Mandatory Geniffy Behaviour

Geniffy is not optional for this Buildathon.

The project must demonstrate meaningful use of Geniffy.

### Required operations

**A. Save**

Save relevant information from real user interactions.

Examples:
- Customer preferences.
- Order context.
- Payment promises.
- Relevant business notes.

**B. Retrieve**

Retrieve relevant memories before the assistant responds or acts.

The application must demonstrate that memory affects the actual workflow.

**C. Correct**

When a payment arrives, an order changes, or remembered information becomes incorrect, the system must correct the relevant memory.

**D. Cross-session recall**

The system must preserve useful context across separate conversations or sessions.

A memory that only exists in the current conversation is not sufficient.

### Required demonstration

The application should demonstrate:

1. A customer interaction is received.
2. Relevant information is saved through Geniffy.
3. The session ends.
4. A later session begins.
5. The assistant retrieves the correct memory.
6. The assistant uses that memory to continue the task.
7. A correction is made when new information arrives.

This is the core memory demonstration.

---

## 5. Geniffy Eligibility — Pass/Fail Requirements

The rulebook establishes Geniffy compliance as an eligibility condition before normal judging.

A project that fails the mandatory requirements risks being excluded from judging.

The following approaches are not sufficient:

- Making one hello-world Geniffy API call.
- Using Geniffy only as an unrelated side feature.
- Using one shared memory space for all shops without proper isolation.
- Showing fake or pre-recorded memory results as proof.
- Saving information without retrieving it later.
- Retrieving memory without using it in the actual product workflow.
- Claiming cross-session recall without demonstrating it.

### Coding-agent integration

The rulebook discusses connecting a coding agent through Geniffy MCP.

There is some wording variation concerning whether this connection is mandatory for every implementation path.

**Safest approach:**
- Connect the coding agent through Geniffy MCP where possible.
- Document the integration.
- Capture evidence of the connection.
- Demonstrate that the product itself uses Geniffy meaningfully.

Do not confuse coding-agent MCP integration with the application's own Geniffy integration. They are separate things.

---

## 6. Geniffy API Demonstration

DHANDLY's existing implementation has previously been reported to use:

- `briefing()`
- `memories.add()`
- `memories.correct()`

The new agent must verify the current SDK and API usage.

The demonstration must show actual calls and their outcomes.

Do not create fake UI indicators that claim memory was saved or retrieved when no corresponding operation occurred.

### Recommended evidence

Capture:
- Memory space configuration.
- Shop-level isolation.
- Customer-level separation.
- Actual save operation.
- Actual retrieval operation.
- Actual correction operation.
- Cross-session recall.

Use synthetic test customers and synthetic business data.

---

## 7. Demo Scenario

The official problem statement describes a customer ordering and paying partially, followed by a later repeat-order request.

Use a complete scenario similar to the following.

### First interaction

Customer:

"Give me 5 kg rice and 2 kg atta."

System:
- Identifies the customer.
- Retrieves relevant context.
- Checks product information and stock.
- Calculates the order using database prices.
- Creates the order after the required confirmation.
- Records the payment transaction.
- Saves relevant context in Geniffy.

### Partial payment

Customer pays part of the invoice.

System:
- Records the actual payment.
- Updates the authoritative ledger.
- Calculates the remaining due.
- Corrects relevant payment context in Geniffy.

### Later interaction

Customer:

"Same as last time."

System:
- Identifies the correct customer.
- Retrieves relevant memory.
- Retrieves the exact historical order from PostgreSQL.
- Reconstructs the order.
- Checks current prices and stock.
- Presents the order for confirmation.
- Shows the outstanding balance.

### Additional modification

Customer:

"Same as last time, plus 2 kg atta."

System:
- Retrieves the correct historical order.
- Adds the requested quantity.
- Recalculates the order.
- Requires confirmation before creating the transaction.

The demonstration must use actual application workflows, not a scripted response pretending to perform database operations.

---

## 8. Data Privacy and Security Requirements

Use synthetic data or data that the team is authorized to use.

Do not expose:
- Real customer personal information.
- Real customer financial records.
- Production credentials.
- API keys.
- Access tokens.
- Private environment variables.

The repository must not contain secrets.

Include an `.env.example` file containing variable names and safe placeholder values.

The README must explain the Geniffy integration and link to relevant implementation files.

---

## 9. Pre-existing Work Disclosure

The rulebook requires transparency regarding pre-existing work.

DHANDLY existed before the Buildathon submission period.

Therefore, the team must clearly disclose:
- Which parts existed before the event.
- Which parts were modified during the event.
- Which parts were newly implemented during the event.
- Which features were substantially improved during the event.

Do not represent the entire pre-existing application as newly developed during the competition.

Judging is based on work created during the permitted event period, subject to the organizer's rules.

Maintain:
- Git commit history.
- Pull request history.
- Implementation notes.
- Screenshots of meaningful changes.
- Test evidence.

Do not manipulate commit dates or history to create a false impression of development activity.

---

## 10. Team Requirements

The official materials specify a two-member team.

Each team member should have their own Geniffy account, as required by the rulebook.

The new agent must not invent or assume team-member details.

Verify:
- Team registration.
- Member names.
- Member accounts.
- Submission details.
- Any organizer-specific registration requirements.

---

## 11. Judging Criteria

The official judging weights are:

| Criterion | Weight |
|---|---:|
| Geniffy depth | 30% |
| Technical execution | 20% |
| Problem and impact | 20% |
| Memory moment and demo | 15% |
| UX and creativity | 15% |
| **Total** | **100%** |

### Priority interpretation

**Geniffy depth — 30%**

The most important area.

Demonstrate real memory saving, retrieval, correction, isolation, and cross-session recall.

**Technical execution — 20%**

Demonstrate:
- Reliable transactions.
- Correct database behaviour.
- Secure authorization.
- Error handling.
- Stable application workflows.

**Problem and impact — 20%**

Explain how DHANDLY solves real neighbourhood retail problems.

**Memory moment and demo — 15%**

Make the repeat-order memory workflow obvious and convincing.

**UX and creativity — 15%**

Make the application easy to use for non-technical shopkeepers.

---

## 12. Important Dates

According to the official schedule reviewed on 16 December 2026:

| Date | Event |
|---|---|
| 12–19 December 2026 | Online build/submission period |
| 19 December 2026 | Online submission deadline |
| 20–22 December 2026 | Judging period |
| 23 December 2026 | Shortlist announcement |
| 26 December 2026 | Live final day |

### Live final details

Previously published information:

- Date: 26 December 2026.
- Time: 10 AM–5 PM.
- Venue: Regent Education and Research Foundation (RERF), Barrackpore, Kolkata.

Venue and timing may change.

Check the official website and organizer announcements before travelling.

---

## 13. Submission Requirements

The official rulebook and brand kit describe the following submission materials.

### Application

- Working application/demo.
- Public source-code repository.
- Short README.
- Clear Geniffy integration explanation.
- Links to relevant source files.
- Demo video.
- Developer feedback form.

### Demo video

The rulebook specifies a three-minute video.

The presentation template also references a two-minute walkthrough link.

This is a discrepancy between the reviewed materials.

**Recommended action:** Follow the three-minute requirement in the rulebook unless the organizer confirms otherwise.

The video should clearly demonstrate:
- Customer interaction.
- Geniffy memory saving.
- Session change.
- Memory retrieval.
- Repeat-order understanding.
- Memory correction.
- Actual business transaction workflow.

Avoid spending most of the video on the landing page or generic feature tours.

### Repository documentation

The README should include:
- Project description.
- Problem statement.
- Solution.
- Features.
- Technology stack.
- Geniffy integration.
- Architecture.
- Setup instructions.
- Environment variables.
- Testing instructions.
- Demo URL.
- Video URL.
- Team details.

Do not expose secrets.

---

## 14. Official Presentation Template

The official presentation template contains seven slides.

Use the official template from the brand kit.

### Slide 1 — Project introduction

Include:
- DHANDLY name.
- One-line description.
- Team details.
- Project branding.

Suggested description:

"DHANDLY turns everyday shop conversations into organized orders, payments, customer memory, and business operations."

### Slide 2 — Problem

Explain:
- Who experiences the problem.
- How orders are currently managed.
- Why handwritten khatas and fragmented WhatsApp messages cause difficulties.
- Why the problem matters.

Use a realistic neighbourhood-retail example.

### Slide 3 — Solution

Explain the DHANDLY solution.

Highlight three benefits:
1. Conversational business operations.
2. Reliable customer credit and transaction tracking.
3. Persistent customer context through Geniffy.

Include an application screenshot.

### Slide 4 — How it works

Show:

Customer message
→ AI interpretation
→ Geniffy memory retrieval
→ PostgreSQL verification
→ Authorized transaction
→ Memory update

Include the technology stack.

### Slide 5 — Demo

Include:
- Demo video link.
- Live application URL.
- GitHub repository.
- Important screenshots.

Make the memory workflow the main focus.

### Slide 6 — Impact and next 30 days

Explain:
- Expected benefits for shopkeepers.
- Reduced manual recordkeeping.
- Better customer history.
- Improved payment tracking.
- Future development priorities.

Do not present hypothetical impact as measured results.

### Slide 7 — Team and closing

Include:
- Team member details.
- Roles.
- Contact information.
- Thank-you message.

---

## 15. Brand Kit Documentation Requirements

The reviewed brand kit specifies:

- Presentation using the official seven-slide template.
- `docs/slides.pdf`
- `docs/architecture.png`

The repository should also contain a clear README.

The new agent must inspect the official template before preparing the final deck.

Do not invent brand colours, typography, logos, or slide layouts without checking the brand kit.

---

## 16. Live Final Demonstration

The rulebook indicates that judges may ask teams to restart the application or add a new memory during the live demonstration.

Therefore, DHANDLY must be genuinely functional.

Prepare for:

- Restarting the application.
- Creating a new synthetic customer.
- Saving a new memory.
- Ending the current session.
- Retrieving memory in a new session.
- Performing a repeat order.
- Correcting a memory.
- Showing the updated customer balance.

The demo must not depend entirely on pre-recorded data.

A backup video may be useful if internet connectivity fails, but it does not replace a working application.

---

## 17. DHANDLY-Specific Compliance Checklist

### Geniffy eligibility

- [ ] Correct Geniffy SDK version verified.
- [ ] One memory space per shop verified.
- [ ] Customer separation verified.
- [ ] Shop isolation tested.
- [ ] Memory retrieval before action demonstrated.
- [ ] New memories saved from real interactions.
- [ ] Incorrect memories corrected.
- [ ] Cross-session recall demonstrated.
- [ ] No fake or pre-recorded memory results.

### PS-02 functionality

- [ ] Customer orders captured.
- [ ] Repeat orders understood.
- [ ] Customer dues displayed.
- [ ] Payment reminder drafts generated.
- [ ] Daily delivery list available.
- [ ] Daily collection list available.
- [ ] Partial payment workflow demonstrated.
- [ ] Outstanding balance remains accurate.

### Technical execution

- [ ] Latest TypeScript checks pass.
- [ ] Latest lint checks pass.
- [ ] Relevant unit tests pass.
- [ ] Database integration tests pass.
- [ ] Latest CI passes.
- [ ] Authorization verified.
- [ ] Transaction safety verified.
- [ ] Rate limiting verified.
- [ ] Production environment verified.
- [ ] No secrets committed.

### Submission

- [ ] Working demo.
- [ ] GitHub repository.
- [ ] README completed.
- [ ] Geniffy implementation documented.
- [ ] Three-minute demo video, or organizer-confirmed duration.
- [ ] Seven-slide presentation.
- [ ] `docs/slides.pdf`.
- [ ] `docs/architecture.png`.
- [ ] Developer feedback form.
- [ ] Pre-existing work disclosed.
- [ ] Team registration verified.

---

## 18. Final Compliance Principle

Do not optimize DHANDLY only for visual presentation.

The central judging requirement is meaningful Geniffy memory integrated into a real neighbourhood-retail workflow.

A beautiful dashboard cannot compensate for:
- Incorrect memory isolation.
- Fake memory retrieval.
- Missing cross-session recall.
- Incorrect customer balances.
- Unreliable transactions.

The final submission must demonstrate a working system with evidence.

**Priority: Eligibility first, working memory workflow second, technical reliability third, presentation quality fourth.**