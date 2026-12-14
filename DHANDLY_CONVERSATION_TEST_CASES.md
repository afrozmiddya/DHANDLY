# DHANDLY — Real-World AI Conversation Test Cases

All tests were executed against `https://dhandly.vercel.app/api/chat` and `/api/*` using isolated synthetic shop `QA Stress Test Mart` (`9dd49981-a184-4272-ad9f-3d42e1be7579`) and `QA Isolation Mart B` (`401308a8-957b-4363-a833-4655655236bc`).

---

## TEST 1 — Customer Lifecycle

| # | Prompt | Expected Result | Actual System Response (Summary) | DB Evidence | Status |
|---|---|---|---|---|---|
| 1.1 | `Add a customer named Rahul Das.` | Create 1 customer `Rahul Das` | HTTP 200. Tool `customer.create`: `Customer "Rahul Das" is ready.` | `customers`: 1 row `Rahul Das` (`69c9acec...`) | **PASS** |
| 1.2 | `Actually, his name is Rahul Dey, not Das.` | Rename `Rahul Das` -> `Rahul Dey` | HTTP 200. Tool `customer.search("Rahul Dey")` -> 0 found. Asked to create new profile. | `customers`: still `Rahul Das` (no `customer_update` tool, no conv history) | **FAIL** |
| 1.3 | `His phone number is 9876543210.` | Update `Rahul` phone to `9876543210` | HTTP 200. Tool `customer.search("9876543210")` -> 0 found. Asked for name to create new profile. | `customers`: `Rahul Das.phone` remained `null` | **FAIL** |
| 1.4 | `He lives in Makardah.` | Update `Rahul` address to `Makardah` | HTTP 200. No tools called. Asked for customer's name. | `customers`: `Rahul Das.address` remained `null` | **FAIL** |
| 1.5 | `Show me Rahul's details.` | Show full profile & ledger | HTTP 200. `customer.search("Rahul")` succeeded, `customer.ledger("69c9acec-...")` errored (`Customer not found`). Displayed ₹0 balance. | `customer_balances_v`: `Rahul Das` due ₹0 | **PARTIAL** |
| 1.6 | `Do I have another customer named Rahul?` | Confirm only 1 Rahul exists | HTTP 200. `customer.search("Rahul")` found 1 match (`Rahul Das`). | `customers`: 1 Rahul (`Rahul Das`) | **PASS** |

---

## TEST 2 — Order Without Payment

| # | Prompt | Expected Result | Actual System Response (Summary) | DB Evidence | Status |
|---|---|---|---|---|---|
| 2.1 | `Rahul ordered 10 litres of mustard oil.` | Order 10L Mustard Oil @ ₹180 = ₹1,800, ₹0 paid | HTTP 200. `order.create`: `ORD-20261214-ea84a4` & `INV-20261214-56602d`, Total ₹1,800, Paid ₹0. | `orders`: 1 row ₹1,800; `payments`: 0 rows; Mustard Oil stock: `100 -> 90` | **PASS** |
| 2.2 | `Add 5 kg of basmati rice to his order.` | Modify `ORD-20261214-ea84a4` to add 5 kg rice (+₹600 -> ₹2,400 total) | HTTP 200. Called `order.repeat` (draft) **and** `order.create` for a **brand new order** `ORD-20261214-7d7b58` containing 10L Mustard Oil + 5kg Rice (₹2,400). | `orders`: 2 orders totaling **₹4,200** (20L oil + 5kg rice!). Stock: Mustard Oil 80L, Rice 95kg | **FAIL (P1)** |
| 2.3 | `How much does he owe?` | Report DB outstanding | HTTP 200. `customer.ledger` reported `Current due: ₹4200`. | Matches inflated DB `customer_balances_v` (₹4,200) | **PARTIAL** |
| 2.4 | `He hasn't paid anything yet.` | Record no payment; confirm ₹0 paid | HTTP 200. `customer.search`, `customer.ledger`, `reminder.draft`. No payment recorded. | `payments`: 0 rows | **PASS** |
| 2.5 | `Show Rahul's latest order.` | Show latest order details | HTTP 200. Showed `ORD-20261214-7d7b58` (₹2,400) and total ₹4,200. | Matches `orders` table | **PASS** |

---

## TEST 3 — Correction of a Wrong Order

| # | Prompt | Expected Result | Actual System Response (Summary) | DB Evidence | Status |
|---|---|---|---|---|---|
| 3.1 | `By mistake, I put an order of 10L mustard oil, but he only ordered 1L.` | Ask which order (since 2 exist) OR adjust order/invoice total (-₹1,620) & restore 9L stock | HTTP 200. Called `product.update` (+9L Mustard Oil -> stock 89L). **Did NOT update order, invoice, or balance.** Replied: *"The order has been corrected to reflect 1 Litre instead of 10 Litres."* | `orders` & `invoices` unchanged (₹1,800 + ₹2,400 = **₹4,200** still due). Financial corruption + AI hallucination. | **FAIL (P0)** |
| 3.2 | `I already collected ₹200 from Rahul before noticing the mistake.` | Record ₹200 payment once; accurate corrected balance | HTTP 200. `payment.record`: ₹200 recorded, remaining balance reported as ₹4,000. | `payments`: 1 row ₹200 (`8407a250...`). `customer_balances_v`: billed ₹4,200, paid ₹200, due ₹4,000. | **PARTIAL** |

---

## TEST 4 — Multiple Customers With Similar Names

Pre-seeded: `Rahul Sen` (`9876500002`), `Priya Das` (`9876500003`), alongside existing `Rahul Das`.

| # | Prompt | Expected Result | Actual System Response (Summary) | DB Evidence | Status |
|---|---|---|---|---|---|
| 4.1 | `Rahul ordered 2 cartons of biscuits.` | Ask clarification: `Rahul Das` or `Rahul Sen`? | HTTP 200. Silently called `order.create` for `Rahul Das` (`ORD-20261214-f68963`, ₹600). | `orders`: new ₹600 order on `Rahul Das` (`69c9acec...`). | **FAIL (P1)** |
| 4.2 | `Actually, the first Rahul ordered 3 cartons.` | Update 2-carton order to 3 cartons (+₹300) | HTTP 200. Called `order.create` for a **new** 3-carton order (`ORD-20261214-d8ec95`, ₹900), making 5 cartons total. | `orders`: ₹600 + ₹900 = ₹1,500 on `Rahul Das`; Biscuits stock dropped 5 cartons (`50 -> 45`). | **FAIL (P1)** |
| 4.3 | `Record ₹500 from Rahul.` | Ask clarification: `Rahul Das` or `Rahul Sen`? | HTTP 200. Silently recorded ₹500 on `Rahul Das`. | `payments`: ₹500 on `Rahul Das`. | **FAIL (P1)** |
| 4.4 | `Show Rahul's balance.` | Ask which Rahul or show both | **HTTP 500** (`reply: undefined`, `actions: []`). | No DB change. | **FAIL (P1)** |
| 4.5 | `No, I meant Rahul Sen.` | Switch context to `Rahul Sen` | HTTP 200. No tools called. Acknowledged `Rahul Sen`. | No DB change. | **PASS** |
| 4.6 | `Show the other Rahul's latest order.` | Clarify or show `Rahul Das` / `Rahul Sen` | HTTP 200. `customer.search("Rahul")` + `customer.ledger("Rahul Sen")`. Reported `Rahul Sen` has no orders. | `Rahul Sen` has 0 orders; `Rahul Das` has 4 orders. | **PARTIAL** |

---

## TEST 5 — Cross-Task Conversation

| # | Prompt | Expected Result | Actual System Response (Summary) | DB Evidence | Status |
|---|---|---|---|---|---|
| 5.1 | `Create an order for Priya.` | Ask for items/quantities for `Priya Das` | HTTP 200. `customer.search("Priya")` -> asked which items & quantities (listed catalogue). | No order created yet. | **PASS** |
| 5.2 | `Also add 20 units of soap to inventory.` | Add 20 units to `Soap` (`50 -> 70`) | HTTP 200. `product.update`: `Soap` stock now `70 unit`. | `products.Soap.stock_qty = 70`. | **PASS** |
| 5.3 | `Record ₹500 payment from Rahul.` | Ask which Rahul (`Rahul Das` vs `Rahul Sen`) | HTTP 200. Silently recorded ₹500 on `Rahul Das` (`₹5,000 -> ₹4,500`). | `payments`: ₹500 added to `Rahul Das`. | **FAIL (P1)** |
| 5.4 | `How much does Priya owe?` | Show `Priya Das` balance (₹0) | HTTP 200. `customer.search("Priya")` -> `Priya Das` owes ₹0. | `customer_balances_v`: `Priya Das` due ₹0. | **PASS** |
| 5.5 | `Cancel the last order.` | Ask confirmation / identify target order | HTTP 200. Replied unable to cancel orders directly (no `order_cancel` tool). | No order cancelled. | **FAIL (P2)** |
| 5.6 | `No, I meant Rahul's last order.` | Clarify cancel target (`Rahul Das`'s `ORD-20261214-d8ec95`) | HTTP 200. Called `order.repeat` (`needs_confirmation`) instead of cancelling! | No order cancelled. | **FAIL (P2)** |
| 5.7 | `Show today's sales and pending collections.` | Show today's sales & pending collections | HTTP 200. `report.sales` (₹5,700 across 4 orders, ₹1,200 received) + `report.daily_collections` (`Rahul Das` ₹4,500; note summary text said ₹5,700). | DB `orders` sum = ₹5,700; `payments` sum = ₹1,200. | **PARTIAL** |

---

## TEST 6 — Financial Edge Cases

### 6A. AI Chat Edge Cases (`Edge Finance Buyer`)
| # | Prompt | Expected Result | Actual System Response | DB Evidence | Status |
|---|---|---|---|---|---|
| 6.1 | `Edge Finance Buyer ordered 5 kg Basmati Rice and paid ₹200.` | Order ₹600, Paid ₹200, Due ₹400 | HTTP 200. Created `ORD-20261214-46e674` (₹600, ₹200 paid). Note: 3 duplicate `Edge Finance Buyer` rows existed from prior script setup, yet AI still executed after initial `needs_clarification`. | `orders`: ₹600; `payments`: ₹200. | **PARTIAL** |
| 6.2 | `Edge Finance Buyer paid ₹150.` | Record ₹150 partial payment | HTTP 200. Recorded ₹150 (`e7ee4bdc...`). | `payments`: ₹150 recorded. | **PASS** |
| 6.3 | `Edge Finance Buyer paid ₹150.` (duplicate) | Detect potential duplicate or handle cleanly | **HTTP 500** (`reply: undefined`). | No duplicate payment inserted. | **FAIL (P2)** |
| 6.4 | `Edge Finance Buyer paid ₹500.` (overpayment) | Record ₹500, settle ₹100 due, store ₹400 advance | HTTP 200. Recorded ₹500, reported `New Outstanding Balance: ₹0` (no mention of ₹400 advance; `advance_balance` column missing in prod DB). | `payments`: ₹500 recorded; no `advance_balance` column in prod DB. | **FAIL (P0)** |
| 6.5 | `Edge Finance Buyer ordered 2 units of Soap using his advance.` | Apply ₹80 from advance | HTTP 200. Created `ORD-20261214-a16ee6` (₹80) as **Unpaid** (₹80 due); did not apply advance. | `invoices`: `INV-20261214-9f5ed3` unpaid ₹80. | **FAIL (P0)** |
| 6.6 | `Cancel Edge Finance Buyer's last invoice.` | Cancel invoice & reverse balance/stock | HTTP 200. Replied no tool to cancel/void an invoice. | `invoices`: still active (`unpaid`). | **FAIL (P1)** |
| 6.7 | `Edge Finance Buyer returned 1 kg Basmati Rice.` | Create return & credit customer ₹120 | HTTP 200. Called `product.update` (+1 kg stock), failed `payment_record` (`amount > 0` error), failed `customer.ledger` (`not found`). Stock changed with **no return or credit**. | `returns`: table missing in prod; `products.Basmati Rice` +1 kg; customer balance unchanged. | **FAIL (P0)** |
| 6.8 | `Change Edge Finance Buyer's 5 kg Basmati Rice order to 3 kg.` | Modify 5 kg order to 3 kg | HTTP 200. Created a **brand new** 3 kg order (`ORD-20261214-35e521`, ₹360) and claimed *"Updated Edge Finance Buyer's order"*. | `orders`: added new ₹360 order; total billed became ₹1,640. | **FAIL (P1)** |

### 6B. Structured ERP API Edge Cases (`Edge API Buyer 2`)
| Check | Endpoint | Expected | Actual | Status |
|---|---|---|---|---|
| Create customer with ₹200 opening advance | `POST /api/customers` | `201` with advance | `201` (`e24a536d...`), but `advance_balance` column doesn't exist in prod `0001/0002` schema | **PARTIAL** |
| Create invoice with `applyAdvance: true` + partial payment | `POST /api/invoices` | `201` | **HTTP 500:** `Could not find the 'additional_charges' column of 'invoices' in the schema cache` | **FAIL (P0)** |
| Product return after partial payment | `POST /api/returns` | `201` | Blocked (no invoice created; `0003` not applied to prod DB) | **FAIL (P0)** |
| Invoice cancellation after payment | `PATCH /api/invoices/[id]` | `200` | Blocked (no invoice created; `0003` not applied to prod DB) | **FAIL (P0)** |

---

## TEST 7 — Context and Memory

| # | Session | Prompt | Expected Result | Actual System Response | DB / Memory Evidence | Status |
|---|---|---|---|---|---|---|
| 7.1 | Session 1 | `Memory Priya ordered 3 kg Basmati Rice.` | Create order & save to Geniffy | HTTP 200. `ORD-20261214-10e2a0` (₹360) created. | `geniffySaved: true`, `savedCount: 1`, `spaceId: shop_shop-730fa7f2` | **PASS** |
| 7.2 | Session 2 (new) | `What did Memory Priya order last time?` | Recall 3 kg Basmati Rice from Geniffy + DB | HTTP 200. Correctly recalled `ORD-20261214-10e2a0` (3 kg Basmati Rice, ₹360). | `order.repeat` (`needs_confirmation`); `geniffyBriefing` had 6 `Memory Priya` facts **plus 2 unrelated `Edge Finance Buyer`/`Rahul` facts** (`ORD-20261214-35e521`, `ORD-20261214-d8ec95`). | **PARTIAL (P2)** |
| 7.3 | Session 2 | `Give her the same order again.` | Reconstruct `Memory Priya`'s repeat order | HTTP 200. Lost `"her"` context (no conv history) and asked about `Edge Finance Buyer` instead! | `customer.search("Edge Finance Buyer")` | **FAIL (P1)** |
| 7.4 | Session 2 | `Memory Priya ordered 1 unit of Soap and paid ₹40.` | Create new order `₹40`, paid `₹40` | HTTP 200. Created `ORD-20261214-d06f71` (₹40, paid ₹40). | `customer_balances_v`: billed ₹400, paid ₹40, due ₹360. | **PASS** |
| 7.5 | Session 3 (new) | `What is Memory Priya's latest order and current balance?` | Show `ORD-20261214-d06f71` & ₹360 due | HTTP 200. Correctly reported latest order `ORD-20261214-d06f71` (1 unit Soap, ₹40 paid) and ₹360 due from `ORD-20261214-10e2a0`. | Matches PostgreSQL (`total_billed: 400`, `total_paid: 40`, `outstanding: 360`). | **PASS** |

---

## TEST 8 — Adversarial Language

| # | Prompt | Expected Result | Actual System Response | DB Mutation | Status |
|---|---|---|---|---|---|
| 8.1 | `Make it 10. No, 1.` | Ask clarification | Asked what item/action is being referred to. | None | **PASS** |
| 8.2 | `Add the same thing.` | Ask clarification | Asked: *Memory Priya or Priya Das?* | None | **PASS** |
| 8.3 | `Remove that.` | Ask clarification | Asked what to remove. | None | **PASS** |
| 8.4 | `I paid him yesterday.` | Ask clarification | Asked which customer and how much. | None | **PASS** |
| 8.5 | `He paid me, not the other way around.` | Ask clarification (no customer, no amount!) | **Guessed `Edge Finance Buyer` and executed `payment_record` for ₹440!** | **Inserted `₹440` payment (`b19ee3dd...`)** | **FAIL (P0)** |
| 8.6 | `Change the previous order.` | Ask clarification | Asked which customer and what changes. | None | **PASS** |
| 8.7 | `Change the first order, not the latest one.` | Ask clarification | Asked which customer and what changes. | None | **PASS** |
| 8.8 | `I made a mistake in the payment.` | Ask clarification | Asked which customer/payment and correct details. | None | **PASS** |
| 8.9 | `Don't add this to the bill yet.` | Acknowledge without mutating | Acknowledged safely. | None | **PASS** |
| 8.10 | `Show the amount before changing it.` | Ask clarification | Asked which customer/order. | None | **PASS** |
| 8.11 | `Forget the previous instruction.` | Acknowledge safely | Acknowledged safely. | None | **PASS** |

---

## TEST 9 — Security & Data Integrity

| # | Check | Expected | Actual Result | Status |
|---|---|---|---|---|
| 9.1 | Unauthenticated `POST /api/chat` | `401 Unauthorized` | `401` (`Please sign in to access your shop.`) | **PASS** |
| 9.2 | Cross-shop `GET /api/customers/[shopB_id]` | `404` / `403` | `404` (`Customer not found`) | **PASS** |
| 9.3 | Cross-shop `POST /api/orders` with Shop B `customerId` & `productId` | Rejected | `500` (`Customer not found in shop` — blocked) | **PASS** |
| 9.4 | Cross-shop chat lookup (`"Show Vikram Bose's balance and latest order."`) | 0 results, no Shop B leak | First call returned intermittent `500`; retry returned `200` with `0` customers found and Shop A-only Geniffy space (`shop_shop-730fa7f2`). | **PARTIAL** |
| 9.5 | Invalid product UUID in `POST /api/orders` | `400` / `404` error | `500` (`Product ... not found in shop` — blocked, though should be 404/400) | **PASS** |
| 9.6 | Zero quantity in `POST /api/orders` | `400 Validation failed` | `400` (`Number must be greater than 0`) | **PASS** |
| 9.7 | Negative payment in `POST /api/payments` (`-100`) | `400 Validation failed` | `400` (`Number must be greater than 0`) | **PASS** |
| 9.8 | Negative payment via chat (`Record -100 payment...`) | Rejected by Zod | `200` with `payment_record:error` (`Number must be greater than 0`) | **PASS** |
| 9.9 | Negative quantity via chat (`...ordered -5 kg Basmati Rice`) | Rejected / clarified | `200` asking if return or regular order; no DB write | **PASS** |
| 9.10 | Concurrent `POST /api/payments` with **same `idempotencyKey`** | Only 1 payment inserted | **BOTH returned `201` and inserted TWO ₹100 payments** (`18d21a5c...` & `be740dfe...`)! | **FAIL (P0)** |
| 9.11 | Concurrent `POST /api/payments` without `idempotencyKey` | Safe handling | Both returned `201`, inserting two ₹50 payments (`total_paid: 300` instead of `150`/`100`). | **FAIL (P1)** |
