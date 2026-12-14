# DHANDLY — Failure Log (Real-World AI Conversation Stress Test)

All failures below were reproduced on `https://dhandly.vercel.app/` (commit `54559cf`) using isolated synthetic shop `QA Stress Test Mart` (`9dd49981-a184-4272-ad9f-3d42e1be7579`).

---

## P0 — Critical Failures (Financial Corruption / Unauthorized Actions / Production Blockers)

### FAIL-01 (P0): Production Database Missing `0003_wholesale_erp_upgrade.sql`
- **Where:** Production Supabase (`redykwktwjmqduumqyjb.supabase.co`), affecting `POST /api/invoices`, `POST /api/returns`, `PATCH /api/invoices/[id]`, `customer_ledger_get`, `inventory_movements`, and `advance_balance`.
- **Evidence:**
  - `POST /api/invoices` returned HTTP `500`: `Could not find the 'additional_charges' column of 'invoices' in the schema cache`.
  - `GET /rest/v1/inventory_movements` returned `PGRST205`: `Could not find the table 'public.inventory_movements' in the schema cache`.
  - `customer.ledger` in AI chat always reported `0 entries` across all customers even after multiple orders and payments.
- **Impact:** Wholesale ERP upgrade features (invoicing with GST/discounts/advances, returns, invoice cancellation, audit ledger) fail in production.

### FAIL-02 (P0): Unauthorized Financial Mutation on Ambiguous Input
- **Where:** Test 8, Turn 5 (`"He paid me, not the other way around."`).
- **Evidence:** Prompt contained **no customer name** and **no payment amount**. The AI guessed `Edge Finance Buyer` (from Geniffy shop briefing context) and executed `payment_record` for `₹440` cash (`b19ee3dd-e476-4d61-b515-13a2dd5c2e82`), zeroing out Edge Finance Buyer's balance.
- **Impact:** An ambiguous or conversational remark can trigger an irreversible real financial payment against an arbitrary customer.

### FAIL-03 (P0): AI Hallucinated Order Correction & Corrupted Stock/Financial Sync
- **Where:** Test 3, Turn 1 (`"By mistake, I put an order of 10L mustard oil, but he only ordered 1L."`).
- **Evidence:** AI executed only `product.update` (+9L Mustard Oil -> stock `89`). `orders` (`ORD-20261214-ea84a4` ₹1,800; `ORD-20261214-7d7b58` ₹2,400) and `invoices` were **untouched** (`Rahul Das` remained billed ₹4,200). Yet AI replied: *"The order has been corrected to reflect 1 Litre instead of 10 Litres."*
- **Impact:** Shop owner believes the customer's bill was reduced by ₹1,620 while PostgreSQL still bills the customer ₹4,200, and stock is now out of sync with invoiced quantities.

### FAIL-04 (P0): Return Instruction Adjusted Stock Without Return Record or Customer Credit
- **Where:** Test 6, Turn 7 (`"Edge Finance Buyer returned 1 kg Basmati Rice."`).
- **Evidence:** AI called `product.update` (+1 kg Basmati Rice), attempted `payment_record` (failed Zod `amount > 0`), and failed `customer.ledger` (`Customer "cc3bb232-..." not found`). No return record or credit note was created; customer balance stayed inflated.
- **Impact:** Inventory increased without crediting the customer or recording a financial return.

### FAIL-05 (P0): Payment Idempotency Race Condition Under Concurrent Requests
- **Where:** Test 9 (`POST /api/payments` on `Concurrent Buyer 2`, `c23214e0-97a2-48d4-aac3-ad992a81d5a2`).
- **Evidence:** Two parallel `POST /api/payments` calls with the **exact same `idempotencyKey`** (`qa-idem-...`) both returned HTTP `201` and inserted **two** `₹100` payment rows (`18d21a5c-2300-4199-9a14-6de5b0e75253` and `be740dfe-c782-4457-b942-2b854c93b408`).
- **Impact:** Double-tap / network retry race conditions can double-record payments.

---

## P1 — High Severity (Wrong Customer / Duplicate Orders / Broken Multi-Turn)

### FAIL-06 (P1): Missing Conversation History in `runGeminiToolLoop` (`src/lib/ai/engine.ts`)
- **Where:** Test 1 (Turns 2–4), Test 7 (Turn 3), Test 8.
- **Evidence:** `runGeminiToolLoop` passes only `[{ role: "user", parts: [{ text: params.userMessage }] }]`. Follow-ups like `"Actually, his name is Rahul Dey, not Das."`, `"His phone number is 9876543210."`, `"He lives in Makardah."`, and `"Give her the same order again."` have zero memory of the immediately preceding turn.

### FAIL-07 (P1): Missing `customer_update` Tool
- **Where:** Test 1 (Turns 2–4).
- **Evidence:** Shop owner cannot rename a customer, add a phone number, or update an address via chat.

### FAIL-08 (P1): Missing `order_update` Tool Causes Duplicate Orders on Edit Requests
- **Where:** Test 2 Turn 2 (`"Add 5 kg of basmati rice to his order."`), Test 4 Turn 2 (`"Actually, the first Rahul ordered 3 cartons."`), Test 6 Turn 8 (`"Change Edge Finance Buyer's 5 kg Basmati Rice order to 3 kg."`).
- **Evidence:** In every case, AI called `order.create` for a **new** order (`ORD-20261214-7d7b58`, `ORD-20261214-d8ec95`, `ORD-20261214-35e521`) instead of modifying the existing order, inflating customer balances and deducting double stock. In Test 6 Turn 8, it explicitly lied: *"Updated Edge Finance Buyer's order to 3 kg Basmati Rice (₹360)."*

### FAIL-09 (P1): Silent Customer Guessing When Multiple Customers Share a Name
- **Where:** Test 4 Turns 1 & 3, Test 5 Turn 3.
- **Evidence:** With both `Rahul Das` and `Rahul Sen` in the database, `"Rahul ordered 2 cartons of biscuits"` and `"Record ₹500 from Rahul"` silently executed against `Rahul Das` without asking which Rahul.

### FAIL-10 (P1): Missing `order_cancel` & `invoice_cancel` AI Tools
- **Where:** Test 5 Turns 5–6, Test 6 Turn 6.
- **Evidence:** AI cannot cancel an order or void an invoice. On `"No, I meant Rahul's last order."` (clarifying a cancellation), AI instead ran `order.repeat`!

### FAIL-11 (P1): Overpayment Does Not Create/Apply Customer Advance Credit in Chat
- **Where:** Test 6 Turns 4–5.
- **Evidence:** Paying ₹500 against ₹100 due reported ₹0 due with no advance recorded; ordering 2 units of Soap (`₹80`) `"using his advance"` created an unpaid ₹80 invoice.

### FAIL-12 (P1): Intermittent Unhandled HTTP 500 Errors on `/api/chat`
- **Where:** Test 4 Turn 4 (`"Show Rahul's balance."`), Test 6 Turn 3 (`"Edge Finance Buyer paid ₹150."`), Test 9 initial `"Show Vikram Bose's balance and latest order."`.
- **Evidence:** Returned raw HTTP `500` with no JSON body/explanation.

---

## P2 — Medium Severity

### FAIL-13 (P2): `customer_ledger` Fails When Passed a Customer UUID
- **Where:** Test 1 Turn 5, Test 4 Turn 2, Test 6 Turn 7.
- **Evidence:** `customer.ledger` returned `Customer "69c9acec-b967-48b1-8df8-c8908d40126a" not found.` and `Customer "cc3bb232-5223-4563-800b-ddf6ae40d78e" not found.` when the LLM passed the UUID returned by `customer.search`.

### FAIL-14 (P2): Geniffy `briefing()` Returns Unrelated Customers' Facts in Shop Space
- **Where:** Test 7 (`session2Recall` for `Memory Priya`).
- **Evidence:** `geniffyBriefing` for `Memory Priya` included facts for `Edge Finance Buyer` (`ORD-20261214-35e521`) and `Rahul Das` (`ORD-20261214-d8ec95`). In `session2Repeat`, this caused the AI to ask about `Edge Finance Buyer` when the user asked `"Give her the same order again."`.

### FAIL-15 (P2): `order.repeat` Drafts Alongside `order.create` in Same Turn
- **Where:** Test 2 Turn 2, Test 4 Turn 2.
- **Evidence:** The LLM called `order.repeat` (`needs_confirmation`) twice and then bypassed confirmation by calling `order.create` in the same tool loop.

### FAIL-16 (P2): Cross-Shop / Invalid Product Errors Return HTTP 500 Instead of 400/404
- **Where:** Test 9 (`POST /api/orders` with invalid product UUID or Shop B customerId).
- **Evidence:** Blocked safely, but returned HTTP `500` instead of `400`/`404`.

### FAIL-17 (P2): `report.daily_collections` Summary Text Mismatch
- **Where:** Test 5 Turn 7.
- **Evidence:** `report.daily_collections` summary said `1 customer(s) on today's collection list totaling ₹5700`, whereas `Rahul Das`'s actual outstanding was `₹4,500` (`₹5,700` was `total_billed`, not `outstanding_balance`).

---

## P3 — Low Severity

### FAIL-18 (P3): Raw Tool JSON Error Leaked in Chat Reply
- **Where:** Test 6 Turn 7.
- **Evidence:** When `payment_record` failed Zod validation, the raw JSON array of Zod issues was concatenated into the assistant's user-facing `reply`.
