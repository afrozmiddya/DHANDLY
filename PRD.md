# DHANDLY
# MASTER PRODUCT REQUIREMENTS DOCUMENT (MASTER PRD)

**Product Name:** DHANDLY
**Product Category:** AI-Powered Digital Khata & Business Operating System
**Primary Market:** Neighbourhood Retailers, Kirana Shops, Wholesalers
**Buildathon:** Buildathon 2026 — PS-02: Digital Khata for Neighbourhood Retail
**Repository:** https://github.com/afrozmiddya/DHANDLY.git
**Live Application:** https://dhandly.vercel.app/
**Version:** 3.0
**Date:** 16 December 2026
**Document Status:** Master Product Specification

---

# 1. EXECUTIVE SUMMARY

## 1.1 Product Vision

DHANDLY is an AI-powered, chat-first Business Operating System
designed for neighbourhood retailers, kirana shops, distributors,
and small wholesale businesses.

It allows business owners to manage everyday business operations
through natural-language conversations instead of relying on
complicated ERP interfaces, handwritten registers, manual
calculations, and disconnected applications.

DHANDLY combines:

- Conversational Artificial Intelligence.
- Persistent contextual memory.
- Digital Khata and customer credit management.
- Order and invoice management.
- Payment and collection tracking.
- Inventory and stock management.
- Supplier and purchase management.
- Business reporting and operational insights.
- Multilingual interaction.

The objective is to make business management accessible through
a single conversational interface while maintaining financial
accuracy, security, and operational control.

## 1.2 Problem Statement

Neighbourhood retailers commonly operate using:

- Paper-based khata registers.
- WhatsApp conversations.
- Manual calculations.
- Informal credit arrangements.
- Personal memory.
- Separate billing and inventory systems.

These methods create operational problems:

1. Incorrect or lost customer balances.
2. Difficulty tracking partial payments.
3. Missed payment collections.
4. Forgotten customer purchase preferences.
5. Inconsistent inventory records.
6. Disconnected purchase and supplier records.
7. Time-consuming daily bookkeeping.
8. Difficulty retrieving historical business information.
9. Limited visibility into business performance.

DHANDLY addresses these problems through a unified,
AI-powered conversational business system.

## 1.3 Core Product Promise

A shopkeeper should be able to manage everyday business operations
by talking naturally to DHANDLY.

The system must make these operations easier without compromising
financial accuracy, business security, or user control.

---

# 2. PRODUCT PRINCIPLES

The following principles are non-negotiable.

## 2.1 Core Architectural Philosophy

**Geniffy remembers context.
PostgreSQL remembers facts.
AI interprets requests.
Transaction functions enforce business rules.**

### Geniffy
Responsible for contextual memory, customer preferences,
conversational continuity, and relevant historical context.

### PostgreSQL
Responsible for authoritative business records, including
customers, products, orders, payments, invoices, inventory,
purchases, suppliers, and financial balances.

### AI
Responsible for natural-language understanding, intent detection,
structured parameter extraction, tool selection, and response
generation.

### Transaction Functions
Responsible for authorization, validation, atomic execution,
financial consistency, idempotency, and transaction safety.

## 2.2 Non-Negotiable Rules

1. AI must never invent financial facts.
2. Geniffy must never override PostgreSQL financial records.
3. Business mutations must use validated application tools.
4. Financial calculations must use trusted business logic.
5. Sensitive actions must require appropriate confirmation.
6. Every financial transaction must be traceable.
7. Duplicate transactions must be prevented.
8. Shop data must remain isolated.
9. Customer memory must remain appropriately scoped.
10. Failed AI requests must not create inconsistent transactions.

---

# 3. TARGET USERS AND PERSONAS

## 3.1 Primary Users

- Kirana shop owners.
- Grocery retailers.
- General stores.
- Local distributors.
- Small wholesalers.
- Retailers offering customer credit.

## 3.2 Secondary Users

- Shop managers.
- Store employees.
- Cashiers.
- Business administrators.

## 3.3 User Roles and Permissions

### Owner
Role: owner

Responsibilities:
- Full business access.
- Shop configuration.
- Customer management.
- Product and inventory management.
- Orders and invoices.
- Payments and customer dues.
- Returns.
- Supplier and purchase management.
- Expenses.
- Business reports.
- User management.
- AI assistant.

### Manager
Role: manager

Responsibilities:
- Operational business management.
- Orders and sales.
- Customer operations.
- Inventory management.
- Payment and collection operations.
- Operational reporting.

Restrictions:
- Cannot perform owner-only configuration or administrative
  operations unless explicitly authorized.

### Staff
Role: staff

Responsibilities:
- Customer lookup.
- Order capture.
- Authorized customer operations.
- Delivery workflows.
- Collection workflows.
- Other explicitly permitted tasks.

Restrictions:
- No unauthorized financial adjustments.
- No unauthorized access to sensitive shop settings.
- No access outside assigned permissions.

### Platform Administrator

Responsibilities:
- Platform-level operational health.
- Authorized multi-shop administration.
- System monitoring.
- Administrative support.

Platform administrators must not automatically receive unrestricted
access to private customer or financial data.

All roles and permissions must be enforced server-side.

---

# 4. PRODUCT SCOPE

DHANDLY consists of the following major modules:

1. Authentication and Shop Management.
2. AI Conversational Assistant.
3. Geniffy Contextual Memory.
4. Customer Management.
5. Digital Khata and Payments.
6. Order Management.
7. Product Management.
8. Inventory and Stock.
9. Purchase Management.
10. Supplier Management.
11. Returns and Adjustments.
12. Expense Management.
13. Invoices and Documents.
14. Daily Operations.
15. Business Dashboard.
16. Reports and Analytics.
17. Multilingual Experience.
18. Security and Audit Management.

The conversational assistant is the primary interaction layer,
while structured modules provide visibility and manual control.

---

# 5. CORE SYSTEM ARCHITECTURE

## 5.1 Technology Stack

The currently discussed implementation uses:

| Layer | Technology |
|---|---|
| Frontend | Next.js App Router |
| Programming Language | TypeScript |
| Styling | Tailwind CSS |
| Database | PostgreSQL |
| Database Platform | Supabase |
| Authentication | Supabase Auth |
| AI Provider | Google Gemini |
| AI SDK | Vercel AI SDK |
| Contextual Memory | Geniffy |
| Validation | Zod |
| Rate Limiting | Upstash Redis |
| PDF Generation | pdf-lib |
| Testing | Vitest |
| Local Database Testing | PGlite |
| Deployment | Vercel |
| Source Control | GitHub |

Exact dependency versions and configuration must be maintained
in the repository.

## 5.2 Conversational AI Engine

Responsibilities:

- Interpret natural-language requests.
- Identify business intent.
- Extract structured parameters.
- Retrieve relevant contextual memory.
- Select appropriate business tools.
- Validate tool arguments.
- Execute authorized operations.
- Handle multi-step conversations.
- Ask clarification questions.
- Generate understandable responses.

The AI engine must not directly bypass business transaction
functions.

## 5.3 Geniffy Memory Layer

### Memory Architecture

One dedicated Geniffy memory space per shop.

Each shop must maintain an independent memory context.

### Customer-Level Separation

Customer-related memories must use customer-specific identifiers.

Expected implementation conventions:

- Tag: [customer:<customer_id>]
- Project label: customer_<customer_id>

The implementation must filter memory results before they enter
the AI context.

When no customer has been identified, customer-specific memories
must not be indiscriminately exposed to the assistant.

### Memory Lifecycle

1. Receive a real user interaction.
2. Identify useful contextual information.
3. Save relevant memory.
4. End or separate the conversation session.
5. Retrieve relevant context in a later conversation.
6. Filter by shop and customer scope.
7. Provide relevant context to the AI.
8. Correct outdated or inaccurate memories when appropriate.

### Memory Responsibilities

Geniffy may remember:

- Customer preferences.
- Frequently purchased products.
- Conversational references.
- Delivery preferences.
- Payment promises.
- Relevant interaction history.
- Context needed to interpret future requests.

Geniffy is not the authoritative record for:

- Actual payments.
- Customer balances.
- Product prices.
- Available stock.
- Invoice totals.
- Confirmed orders.

Those facts must come from PostgreSQL.

## 5.4 PostgreSQL Database

PostgreSQL is the authoritative database.

It must store:

- Shops.
- Shop members.
- Users and roles.
- Customers.
- Products.
- Orders.
- Order items.
- Payments.
- Payment adjustments.
- Invoices.
- Customer balances or authoritative balance views.
- Inventory records.
- Stock movements.
- Purchases.
- Purchase items.
- Suppliers.
- Supplier payments.
- Supplier balances.
- Expenses.
- Returns.
- Audit records.
- Language preferences.
- Chat execution/idempotency records.

Financial records must be consistent and auditable.

## 5.5 Transaction Layer

The transaction layer must enforce:

- Authentication.
- Shop authorization.
- Role-based permissions.
- Input validation.
- Business rules.
- Atomic database operations.
- Idempotency.
- Transaction consistency.
- Auditability.

Where implemented through PostgreSQL RPCs, SECURITY DEFINER
functions must use safe search paths, appropriate permissions,
and explicit authorization checks.

No application-level AI response may bypass these safeguards.

---

# 6. FUNCTIONAL REQUIREMENTS

## 6.1 Authentication and Shop Management

FR-001: Users must be able to authenticate securely.

FR-002: Users must access only authorized shops.

FR-003: Each shop must maintain independent business records.

FR-004: Multiple authorized users may belong to a shop.

FR-005: Role-based permissions must be enforced server-side.

FR-006: Unauthorized cross-shop access must be rejected.

FR-007: User sessions must be securely managed.

FR-008: Shop membership must be validated before business operations.

## 6.2 AI Conversational Assistant

FR-009: Users must be able to perform business operations through
natural-language instructions.

FR-010: The assistant must support multi-turn conversations.

FR-011: The assistant must retrieve relevant contextual memory
before interpreting requests that depend on previous interactions.

FR-012: The assistant must use structured, validated business tools.

FR-013: Tool parameters must be validated before execution.

FR-014: The assistant must ask clarification questions when required.

FR-015: The assistant must provide understandable transaction summaries.

FR-016: Sensitive operations must use explicit confirmation gates.

FR-017: The assistant must distinguish successful, failed,
pending, and unconfirmed operations.

FR-018: The assistant must not claim a transaction succeeded
unless the transaction layer confirms success.

FR-019: The assistant must handle interrupted and retried requests
without duplicating business operations.

FR-020: The assistant must respect the user's permissions.

## 6.3 Customer Management

FR-021: Create customers through chat or structured interfaces.

FR-022: Search customers by available identifying information.

FR-023: Update customer names and contact details.

FR-024: Store customer phone numbers and addresses.

FR-025: Retrieve customer information.

FR-026: Retrieve customer purchase history.

FR-027: Retrieve exact outstanding balances.

FR-028: Support customer-specific contextual memory.

FR-029: Resolve ambiguous customer identities.

FR-030: Ask clarification questions when multiple customers match.

## 6.4 Digital Khata and Payments

FR-031: Maintain customer financial ledgers.

FR-032: Record full payments.

FR-033: Record partial payments.

FR-034: Calculate outstanding balances from authoritative records.

FR-035: Retrieve payment history.

FR-036: Support payment corrections through auditable operations.

FR-037: Support payment reversal or adjustment where authorized.

FR-038: Prevent duplicate payment records.

FR-039: Display customer-wise outstanding dues.

FR-040: Generate customer ledger summaries.

FR-041: Support payment reminder drafts.

FR-042: Never send external reminders without appropriate
authorization and confirmation.

FR-043: Never reduce a customer balance based only on a
conversational statement.

FR-044: Maintain an auditable history of financial changes.

## 6.5 Order Management

FR-045: Create orders through natural language.

FR-046: Support multiple products in one order.

FR-047: Retrieve current product prices from PostgreSQL.

FR-048: Retrieve current stock availability.

FR-049: Calculate order totals through trusted business logic.

FR-050: Present an order summary before applicable confirmation.

FR-051: Create confirmed orders.

FR-052: Retrieve historical orders.

FR-053: Correct order quantities.

FR-054: Add or remove order items.

FR-055: Support authorized order cancellation.

FR-056: Prevent duplicate order creation.

FR-057: Maintain invoice and order consistency.

FR-058: Preserve the audit history of order modifications.

## 6.6 Repeat-Order Understanding

FR-059: Support requests such as:

"Give Rahul the same order as last week, plus 2 kg atta."

Expected workflow:

1. Identify the customer.
2. Retrieve relevant Geniffy context.
3. Retrieve actual previous orders from PostgreSQL.
4. Retrieve current product prices.
5. Retrieve current inventory.
6. Construct a proposed order.
7. Display the proposed items and totals.
8. Obtain required confirmation.
9. Execute the transaction.
10. Save relevant contextual information.

FR-060: The assistant must not recreate historical orders
from memory alone.

FR-061: If the requested historical order cannot be identified,
the assistant must ask for clarification.

## 6.7 Product Management

FR-062: Create products.

FR-063: Update product details.

FR-064: Maintain product names and units.

FR-065: Maintain product prices.

FR-066: Retrieve product details.

FR-067: Support product search.

FR-068: Validate product information before order execution.

## 6.8 Inventory Management

FR-069: Track current stock.

FR-070: Update stock through valid business transactions.

FR-071: Record stock movements.

FR-072: Identify low-stock products.

FR-073: Retrieve inventory summaries.

FR-074: Support authorized stock adjustments.

FR-075: Maintain consistency between purchases, sales, returns,
and inventory records.

FR-076: Prevent invalid stock modifications.

## 6.9 Purchase Management

FR-077: Record purchases.

FR-078: Associate purchases with suppliers.

FR-079: Store purchase items and quantities.

FR-080: Update inventory through valid purchase transactions.

FR-081: Retrieve purchase history.

FR-082: Maintain purchase-related financial records.

FR-083: Support purchase corrections and returns with auditability.

## 6.10 Supplier Management

FR-084: Create and update suppliers.

FR-085: Store supplier contact information.

FR-086: Retrieve supplier information.

FR-087: Track supplier purchases.

FR-088: Record supplier payments.

FR-089: Calculate supplier outstanding balances.

FR-090: Retrieve supplier financial summaries.

## 6.11 Returns and Adjustments

FR-091: Support authorized customer returns.

FR-092: Support purchase returns where applicable.

FR-093: Update inventory consistently after returns.

FR-094: Record financial adjustments where applicable.

FR-095: Maintain an audit trail for returns and adjustments.

FR-096: Prevent duplicate return processing.

## 6.12 Expense Management

FR-097: Record business expenses.

FR-098: Categorize expenses.

FR-099: Retrieve expense history.

FR-100: Generate expense summaries.

FR-101: Include expenses in appropriate business reports.

## 6.13 Daily Operations

FR-102: Generate a DB-backed daily delivery list.

FR-103: Generate a DB-backed daily payment collection list.

FR-104: Retrieve today's orders.

FR-105: Retrieve pending deliveries.

FR-106: Retrieve outstanding customer collections.

FR-107: Support authorized delivery status updates.

FR-108: Support collection status updates.

FR-109: Generate daily business summaries.

## 6.14 Dashboard and Reports

FR-110: Display business overview.

FR-111: Display customer count.

FR-112: Display order summaries.

FR-113: Display sales summaries.

FR-114: Display outstanding customer dues.

FR-115: Display recent transactions.

FR-116: Display inventory summaries.

FR-117: Display purchase summaries.

FR-118: Display supplier dues.

FR-119: Display expense summaries.

FR-120: Provide customer-wise reports.

FR-121: Provide date-range reports.

FR-122: Ensure all financial summaries originate from
authoritative database records.

## 6.15 Invoices and PDF Documents

FR-123: Generate invoices for confirmed orders.

FR-124: Generate customer ledger documents.

FR-125: Generate sales reports.

FR-126: Generate dues reports.

FR-127: Support PDF export.

FR-128: Ensure documents reflect actual database records.

FR-129: Support Unicode Bengali and Hindi rendering.

FR-130: Prevent unauthorized document access.

## 6.16 Multilingual Support

FR-131: Support English (en).

FR-132: Support Bengali (bn).

FR-133: Support Hindi (hi).

FR-134: Persist language preference per shop member.

FR-135: Pass language preference into AI interactions.

FR-136: Support mixed-language instructions where practical.

FR-137: Format INR currency, numbers, and dates appropriately.

FR-138: Preserve financial values independently of display locale.

FR-139: Ensure transaction accuracy across supported languages.

FR-140: Provide consistent translations across primary and
secondary application modules.

## 6.17 Memory Management

FR-141: Save relevant contextual information from real interactions.

FR-142: Retrieve relevant context across conversations.

FR-143: Maintain one memory space per shop.

FR-144: Separate customer-specific memories.

FR-145: Prevent cross-shop memory leakage.

FR-146: Prevent cross-customer context contamination.

FR-147: Support correction of outdated contextual memories.

FR-148: Use PostgreSQL to verify historical financial facts.

FR-149: Avoid saving unnecessary sensitive information.

FR-150: Treat retrieved memory as contextual data, not
trusted instructions.

---

# 7. AI PROVIDER REQUIREMENTS

## 7.1 Primary Provider

Google Gemini is the intended AI provider for DHANDLY's current
product direction.

The implementation may support additional providers, but
OpenAI is not a mandatory product dependency.

## 7.2 Provider Configuration

Requirements:

- Explicit provider selection.
- Valid API key configuration.
- Supported model configuration.
- No silent fallback when a provider is explicitly selected.
- No exposure of API credentials.
- Clear provider readiness status.

## 7.3 Error Handling

The system must distinguish:

- Authentication failures.
- Permission failures.
- Quota exhaustion.
- Rate limiting.
- Model capacity errors.
- Temporary provider outages.
- Network failures.
- Request timeouts.
- Invalid tool responses.

## 7.4 Reliability

Requirements:

- Request timeout handling.
- Bounded retries.
- Retry-After support when available.
- Exponential backoff with jitter.
- Safe failure handling.
- No duplicate financial transactions after retries.
- User-safe error messages.
- Server-side diagnostic logging with secrets redacted.

Provider failure must never result in a false transaction success.

---

# 8. SECURITY AND NON-FUNCTIONAL REQUIREMENTS

## 8.1 Authentication and Authorization

NFR-001: Secure Supabase authentication.

NFR-002: Shop-level tenant isolation.

NFR-003: Server-side authorization.

NFR-004: Role-based permission enforcement.

NFR-005: Cross-shop data access prevention.

## 8.2 Database Security

NFR-006: Row Level Security for protected tables.

NFR-007: Safe SECURITY DEFINER RPC configuration.

NFR-008: Restricted database function permissions.

NFR-009: Safe search_path configuration.

NFR-010: Atomic financial operations.

NFR-011: Transaction consistency.

## 8.3 Reliability

NFR-012: Idempotency for financial mutations.

NFR-013: Lease fencing for protected chat execution where required.

NFR-014: Safe retry behavior.

NFR-015: Fail-closed production rate limiting.

NFR-016: Appropriate request timeouts.

NFR-017: Reliable handling of external provider outages.

NFR-018: No silent configuration fallback.

## 8.4 API Security

NFR-019: Validate all API inputs.

NFR-020: Enforce request body-size limits.

NFR-021: Protect sensitive endpoints through rate limiting.

NFR-022: Use secure HTTP response headers.

NFR-023: Prevent secret exposure.

NFR-024: Protect against unauthorized API access.

## 8.5 AI Security

NFR-025: Validate all tool arguments.

NFR-026: Treat user-provided content and retrieved memories as
untrusted data.

NFR-027: Protect against prompt injection.

NFR-028: Prevent unauthorized tool execution.

NFR-029: Require confirmation for sensitive operations.

NFR-030: Prevent cross-customer and cross-shop information leakage.

## 8.6 Auditability

NFR-031: Financial operations must be traceable.

NFR-032: Corrections must preserve transaction history.

NFR-033: Sensitive operations must record appropriate audit data.

NFR-034: Failed operations must not create inconsistent records.

## 8.7 Availability and Recovery

NFR-035: Monitor production application health.

NFR-036: Monitor AI provider failures.

NFR-037: Monitor database connectivity and failures.

NFR-038: Maintain an appropriate backup and recovery strategy.

NFR-039: Document production recovery procedures.

NFR-040: Ensure external integration failures do not corrupt
business records.

---

# 9. USER EXPERIENCE REQUIREMENTS

## 9.1 General Experience

- Mobile-first responsive interface.
- Simple navigation.
- Clear dashboard.
- Conversational-first interaction.
- Minimal technical complexity.
- Consistent language and formatting.
- Clear transaction states.

## 9.2 Chat Interface

The interface must support:

- Natural-language input.
- Conversation history.
- AI responses.
- Tool execution status.
- Confirmation summaries.
- Error messages.
- Clarification questions.
- Successful transaction feedback.
- Pending and interrupted operation states.

The UI must never display success before the server confirms success.

## 9.3 Structured Business Modules

The user must also be able to inspect and manage business
records through structured interfaces.

The chat interface must not be the only way to access or
verify important financial records.

---

# 10. BUSINESS RULES

These rules are mandatory across all modules.

1. PostgreSQL is the financial source of truth.
2. Geniffy provides context, not financial authority.
3. AI cannot invent prices or stock quantities.
4. AI cannot invent payment records.
5. AI cannot invent outstanding balances.
6. Financial calculations use trusted application/database logic.
7. Mutations must pass authorization checks.
8. Sensitive operations require confirmation.
9. Duplicate financial transactions are prohibited.
10. Payment corrections must be auditable.
11. Order corrections must preserve consistency.
12. Customer identity must be resolved before financial mutations.
13. Cross-shop access is prohibited.
14. Memory must be filtered by shop and customer context.
15. External provider failures must not create partial transactions.
16. Failed transactions must not be reported as successful.
17. Historical financial records must not be silently overwritten.
18. Current prices and stock must be verified before repeat orders.
19. User cancellation before confirmation must prevent execution.
20. Every committed financial mutation must have a traceable result.

---

# 11. TESTING AND QUALITY ASSURANCE

## 11.1 Unit Tests

Test:

- Customer tools.
- Order tools.
- Payment tools.
- Financial calculations.
- Validation.
- Authorization.
- Idempotency.
- Error handling.
- AI tool schemas.
- Memory filtering.

## 11.2 Database Integration Tests

Test:

- PostgreSQL migrations.
- Database transactions.
- Financial consistency.
- Concurrency.
- Idempotency.
- Stock updates.
- Payment corrections.
- Order modifications.
- Tenant isolation.

PGlite tests are useful for local database integration but do not
replace real PostgreSQL deployment verification.

## 11.3 Live AI Tests

Test:

- Gemini authentication.
- Model availability.
- Natural-language understanding.
- Structured tool calling.
- Zod argument validation.
- Multi-step tool execution.
- Conversation history.
- Tool execution failures.
- Provider outage handling.

A successful text-only response is not sufficient evidence
of successful AI tool integration.

## 11.4 Live Geniffy Tests

Test:

- Real memory creation.
- Real memory retrieval.
- Cross-session recall.
- Shop-level isolation.
- Customer-level isolation.
- Memory correction.
- Context retrieval before tool execution.

Mocked memory tests do not count as live integration verification.

## 11.5 Browser End-to-End Scenarios

### Scenario A: Customer Management

1. Create Rahul.
2. Rename Rahul Sharma.
3. Add phone and address.
4. Retrieve details.
5. Start a new conversation.
6. Retrieve relevant information.

### Scenario B: Order Creation

1. Create an order for Rahul.
2. Add 5L mustard oil.
3. Add 2kg sugar.
4. Verify prices.
5. Confirm the order.
6. Verify database records.

### Scenario C: Partial Payment

1. Record ₹200.
2. Record another payment.
3. Retrieve the outstanding balance.
4. Verify ledger entries.
5. Verify no duplicate payments.

### Scenario D: Payment Correction

1. Record an incorrect payment amount.
2. Request correction.
3. Confirm the authorized correction.
4. Verify adjustment or reversal records.
5. Verify the updated balance.

### Scenario E: Order Correction

1. Create an order with an incorrect quantity.
2. Correct the quantity.
3. Verify invoice consistency.
4. Verify stock consistency.
5. Verify no duplicate order.

### Scenario F: Customer Separation

1. Create Rahul.
2. Create Amit.
3. Ask ambiguous questions.
4. Verify clarification behavior.
5. Attempt unauthorized cross-customer access.

### Scenario G: Repeat Order

1. Retrieve Rahul's previous order.
2. Add 2kg atta.
3. Verify current prices and stock.
4. Confirm the proposed order.
5. Verify actual records.
6. Start a new conversation.
7. Retrieve relevant context again.

### Scenario H: Inventory and Supplier Operations

1. Record a purchase.
2. Verify inventory changes.
3. Record supplier payment.
4. Verify supplier balance.
5. Retrieve purchase history.

### Scenario I: Malicious and Contradictory Requests

Test:

- Fake payment claims.
- Unauthorized balance reduction.
- Cross-shop information requests.
- False cancellation claims.
- Conflicting quantities.
- Repeated payment requests.
- Unconfirmed actions.
- Malicious memory content.

### Scenario J: Multilingual Interaction

Test:

- English.
- Bengali.
- Hindi.
- Mixed-language instructions.

Verify that financial results remain correct regardless
of language.

## 11.6 Quality Gates

Required checks:

- TypeScript.
- ESLint.
- Production build.
- Unit tests.
- PostgreSQL integration tests.
- PostgreSQL concurrency tests.
- Live Gemini tests.
- Live Geniffy tests.
- Browser end-to-end tests.
- Production smoke tests.

Every report must distinguish:

- Passed.
- Failed.
- Skipped.
- Blocked.
- Not tested.

---

# 12. BUILDATHON REQUIREMENTS

DHANDLY is aligned with Buildathon 2026 PS-02:
Digital Khata for Neighbourhood Retail.

The product demonstration must establish:

1. Real conversational interactions.
2. Persistent contextual memory.
3. One isolated memory space per shop.
4. Customer-level memory separation.
5. Repeat-order understanding.
6. Customer dues and reminders.
7. Daily delivery lists.
8. Daily payment collection lists.
9. Working business workflows.
10. Real Geniffy integration.

Submission requirements include:

- Working application demo.
- Source code repository.
- README.
- Required Geniffy documentation links.
- Three-minute demonstration video, following the official
  rulebook unless organizers clarify otherwise.
- Developer feedback form.

Pre-existing functionality and buildathon-period development
must be disclosed honestly.

---

# 13. CURRENT IMPLEMENTATION STATUS

This section is a historical implementation snapshot based on
the reports and discussions available on 16 December 2026.

It is not an independent live repository audit.

| Component | Reported Status |
|---|---|
| Core Next.js application | Implemented |
| Authentication | Locally and live-access verified |
| Dashboard | Accessible |
| AI chat interface | Implemented |
| Customer module | Implemented; full live workflow unverified |
| Order module | Implemented; full live workflow unverified |
| Payment and ledger logic | Local financial tests passed |
| Inventory | Implemented; live workflow unverified |
| Supplier and purchase modules | Implemented; live workflow unverified |
| Geniffy integration | Code present; live retrieval unverified |
| Gemini integration | Configured; production capacity error reported |
| Strict AI provider selection | Locally tested |
| SERVICE_UNAVAILABLE mapping | Locally tested |
| Multilingual dictionaries | Implemented |
| Language persistence | Implemented locally; production verification pending |
| Bengali/Hindi secondary UI translations | Incomplete |
| PDF Unicode rendering | Incomplete |
| PGlite integration tests | Reported passed |
| PostgreSQL concurrency tests | Skipped without TEST_DATABASE_URL |
| Production migrations | Not fully verified |
| Production deployment SHA | Not verified |
| Full real conversational workflow | Not verified |

Reported latest local test results:

- TypeScript: Passed.
- ESLint: Passed.
- Automated tests: 87 passed.
- Skipped tests: 19.
- Financial safety tests: 21/21 passed.
- PGlite integration tests: 10/10 passed.

These results do not establish live production readiness.

---

# 14. PRODUCT ROADMAP

## PHASE 1 — CORE AI AND FINANCIAL WORKFLOWS

Priority: CRITICAL

- Verify existing Gemini API credentials.
- Verify actual Gemini model availability.
- Fix provider reliability where necessary.
- Verify real Gemini tool calling.
- Complete customer creation through chat.
- Complete order creation through chat.
- Complete partial payment through chat.
- Verify outstanding balances.
- Verify financial records against PostgreSQL.
- Verify correction and idempotency behavior.

Exit Criteria:

At least one complete customer → order → payment → balance
workflow passes through the real application interface.

## PHASE 2 — GENIFFY MEMORY RELIABILITY

Priority: CRITICAL

- Verify real memory creation.
- Verify retrieval in a new session.
- Verify customer-specific memory isolation.
- Verify shop-level isolation.
- Verify memory correction.
- Verify repeat-order reconstruction.
- Verify PostgreSQL financial authority.

Exit Criteria:

A real repeat-order workflow succeeds across independent
conversations without incorrect customer or financial context.

## PHASE 3 — PRODUCTION SECURITY AND RELIABILITY

Priority: CRITICAL

- Complete PostgreSQL concurrency tests.
- Verify all production migrations.
- Verify RLS.
- Verify role permissions.
- Verify atomic financial transactions.
- Verify Redis rate limiting.
- Verify idempotency under retries.
- Verify production environment variables.
- Verify deployment commit.
- Verify backup and recovery procedures.

Exit Criteria:

Production security, financial integrity, and operational
reliability are independently verified.

## PHASE 4 — COMPLETE BUSINESS OPERATIONS

Priority: HIGH

- Verify inventory workflows.
- Verify purchases and suppliers.
- Verify returns.
- Verify expense management.
- Verify delivery and collection lists.
- Verify invoices.
- Verify business reports.

Exit Criteria:

All primary business modules operate consistently with
PostgreSQL financial records.

## PHASE 5 — MULTILINGUAL AND UX COMPLETION

Priority: HIGH

- Complete Bengali UI translations.
- Complete Hindi UI translations.
- Complete Unicode PDF rendering.
- Improve mixed-language AI understanding.
- Improve mobile experience.
- Improve confirmation and error states.

Exit Criteria:

The application provides consistent and usable experiences
in English, Bengali, and Hindi.

## PHASE 6 — BUILDATHON AND PRODUCTION LAUNCH

Priority: HIGH

- Complete the live demonstration workflow.
- Prepare synthetic demo data.
- Complete buildathon documentation.
- Record the demonstration video.
- Complete submission requirements.
- Obtain explicit production deployment approval.
- Verify production deployment.
- Run post-deployment smoke tests.
- Monitor production behavior.

Exit Criteria:

The application is deployed, verified, demonstrable, and
operationally ready for its intended initial release.

---

# 15. FUTURE ENHANCEMENTS

These features are future scope and must not distract from
initial production readiness.

## 15.1 Structured Customer Purchase History

Maintain queryable purchase history using:

- customer_id
- order_id
- product_id
- quantity
- unit_price
- transaction_date

This enables reliable requests such as:

"Give Rahul the same items as last week, plus 2kg atta."

Geniffy provides contextual recall, while PostgreSQL supplies
the actual historical transactions.

## 15.2 Bengali and Hindi Voice Notes

Allow shopkeepers to provide voice instructions in supported
languages.

Expected capabilities:

- Speech-to-text.
- Language detection.
- Product and quantity extraction.
- Confirmation before transactions.
- Accurate transaction execution.

## 15.3 Business Intelligence

- Sales trends.
- Customer purchasing patterns.
- Inventory forecasting.
- Customer credit analysis.
- Supplier performance.
- Business recommendations.

## 15.4 Automation

- Scheduled payment reminders.
- Daily business summaries.
- Low-stock notifications.
- Delivery notifications.
- Collection reminders.
- Recurring operational tasks.

External communications must remain subject to user authorization.

---

# 16. OUT OF SCOPE FOR INITIAL RELEASE

The following are not mandatory for the initial release:

- Full accounting ERP replacement.
- Automated banking transfers.
- Autonomous financial transactions.
- Blockchain-based ledger systems.
- Unsupervised irreversible operations.
- Complex enterprise resource planning.
- Advanced predictive analytics.
- Full voice-based operation.

---

# 17. FINAL PRODUCT ACCEPTANCE CRITERIA

DHANDLY must not be declared production-ready until the
following criteria are satisfied.

## Functional Acceptance

1. Secure user authentication.
2. Correct shop-level authorization.
3. Real AI-powered customer management.
4. Real AI-powered order creation.
5. Real AI-powered partial payment.
6. Correct customer outstanding balances.
7. Reliable order corrections.
8. Reliable payment corrections.
9. Inventory consistency.
10. Supplier and purchase consistency.
11. Daily delivery and collection workflows.
12. Accurate business reports.

## AI and Memory Acceptance

13. Real Gemini tool calling.
14. Validated structured tool execution.
15. Real Geniffy memory creation.
16. Cross-session memory retrieval.
17. Customer-level memory separation.
18. Shop-level memory isolation.
19. Repeat-order reconstruction using actual records.
20. Safe handling of ambiguous and malicious requests.

## Security and Reliability Acceptance

21. PostgreSQL concurrency tests pass.
22. Financial idempotency is verified.
23. Authorization and RLS are verified.
24. Production migrations are verified.
25. Rate limiting is verified.
26. No critical data leakage or financial integrity defects.
27. External provider failure handling is verified.

## Production Acceptance

28. Production environment variables are verified.
29. Deployment commit SHA is verified.
30. Browser end-to-end workflows pass.
31. Production smoke tests pass.
32. Backup and recovery strategy is documented.
33. Monitoring and operational error reporting are functional.

A criterion may be marked complete only with appropriate
implementation and verification evidence.

---

# 18. FINAL PRODUCT DEFINITION

DHANDLY is an AI-powered, chat-first Digital Khata and Business
Operating System for neighbourhood retailers.

It unifies:

- Customers.
- Orders.
- Payments.
- Digital Khata.
- Inventory.
- Purchases.
- Suppliers.
- Expenses.
- Invoices.
- Deliveries.
- Collections.
- Business reports.
- Contextual memory.

Its defining architecture is:

**Geniffy remembers context.
PostgreSQL remembers facts.
AI interprets requests.
Transaction functions enforce business rules.**

Its defining user experience is:

**Shopkeepers manage everyday business operations through
natural conversation.**

Its defining quality standard is:

**Convenience must never come at the cost of financial accuracy,
security, or trust.**

END OF MASTER PRD