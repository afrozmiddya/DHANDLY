# DHANDLY — Future Product Requirements (Post-Phase 4)

> **Status:** Future Requirements Specification Only — **NOT** part of Phase 4 production remediation. Do not implement until Phase 4 rollout is complete.

---

## 1. Future Capability A: Multilingual Support (English, Bengali, Hindi)

### 1.1 Product Objective
Enable shopkeepers and staff to operate DHANDLY in **English (default)**, **Bengali (বাংলা)**, or **Hindi (हिन्दी)** across the web UI, AI assistant, and generated documents, while maintaining 100% backward compatibility with existing English workflows.

### 1.2 User Scenarios
- A shop owner selects Bengali (`bn`) or Hindi (`hi`) in Settings; the preference persists across sessions and devices.
- A staff member types a mixed-script or native-script order in chat (e.g., `"রহিমের জন্য ২ কেজি আটা লিখুন"` or `"रहीम के लिए 2 किलो आटा लिखो"`), and the assistant responds in the selected language while resolving canonical product/customer records.
- Invoices and PDFs render localized labels, dates, numbers, and currency (`₹`) cleanly with Unicode font support.

### 1.3 Functional Requirements
- **Supported Languages:** `en` (default), `bn` (বাংলা), `hi` (हिन्दी).
- **Persistent Preference:** User-selectable language stored per user/shop preference.
- **UI Localization:** All navigation, forms, tables, validation errors, and status badges localized.
- **AI Assistant Localization:** System prompts, tool-confirmation prompts, and assistant responses localized (separate from UI i18n).
- **Unicode & Input:** Full UTF-8 / Unicode support for Bengali and Hindi input, search, and customer/product matching.
- **Formatting:** Locale-aware dates, numbers, and `INR (₹)` formatting.
- **Document Localization:** Invoice PDFs (`src/lib/pdf/invoice-pdf.ts`) must embed Unicode-capable fonts for Bengali/Hindi glyphs.

### 1.4 Database, API, AI & Security Considerations
- **Database:** Optional `preferred_language text DEFAULT 'en' CHECK (preferred_language IN ('en','bn','hi'))` on `shop_members` or `business_settings`.
- **API & AI:** Pass `locale` in `/api/chat` and `/api/settings`; AI tool schemas remain canonical English identifiers internally while responses/confirmations are localized.
- **Security:** Validate `locale` against an explicit allowlist (`en | bn | hi`).

### 1.5 Testing & Acceptance Criteria
- Unit tests for locale formatting, Unicode search/matching, and PDF glyph rendering.
- E2E tests verifying Bengali/Hindi chat input -> canonical tool execution -> localized confirmation.
- Zero regressions on existing English (`en`) tests.

---

## 2. Future Capability B: Customer-Specific Purchase Memory

### 2.1 Product Objective
Allow the AI assistant to resolve natural-language repeat/modified order requests such as `"Same as last week, plus 2 kg atta"` using **relational PostgreSQL transaction records** as the single source of truth.

### 2.2 Architectural Requirement (Source of Truth)
- **Use existing relational tables (`orders`, `order_items`, `products`, `customers`)** via `shop_id`, `customer_id`, `order_id`, `order_item_id`, and `product_id`.
- **Do NOT duplicate order history into unstructured AI/Geniffy memory.**
- No redundant preference/history table is needed because `orders` + `order_items` already store `quantity`, `unit`, `product_id`, `created_at` (transaction date), and `status`.

### 2.3 Functional Requirements
1. Retrieve previous orders/items for a resolved `(shop_id, customer_id)`.
2. Identify the target historical order from temporal/ordinal natural language (`"last week"`, `"previous order"`, `"last order"`).
3. Support delta operations:
   - Repeat as-is (`"Give the same items as the last order"`)
   - Add/increase items (`"plus 2 kg atta"`)
   - Remove/decrease items (`"Remove the sugar"`)
4. Resolve items via canonical `product_id` (not just display names), validating units and quantities.
5. Handle multiple matching historical orders or ambiguous references by asking for clarification.
6. Check **current** `products.stock_qty` and `products.price` before proposing the new order.
7. Present the proposed order for **explicit user confirmation**; create the order only after confirmation.
8. Preserve complete historical transaction records unchanged.

### 2.4 Security, Tenant Isolation & Testing
- All historical order queries MUST filter by authenticated `shop_id` and resolved `customer_id`.
- Regression tests for: cross-shop isolation, ambiguous order dates, out-of-stock/price-changed items, and confirmation-gate enforcement.

---

## 3. Prerequisites
- Completion of **Phase 4** production rollout (`0003`–`0015`, Vercel env vars, `QA-007` rotation, PR #1 merge).
