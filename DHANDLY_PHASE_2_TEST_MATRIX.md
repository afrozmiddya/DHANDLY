# DHANDLY — Phase 2 Regression & Acceptance Test Matrix

All Phase 1 tests (`62` CI tests across `postgres-concurrency.test.ts`, `postgres-integration.test.ts`, `p0-financial-safety.test.ts`, `dhandly.test.ts`, `erp-upgrade.test.ts`) must continue passing with zero regressions.

| Finding | Test Cases Required | Verification Layer |
|---|---|---|
| **P2-F01 (`customer_update`)** | 1. Rename customer (`"Actually, his name is Rahul Dey"`) updates single record without creating duplicate.<br>2. Update phone & address via chat.<br>3. Ambiguous name returns `needs_clarification` without mutating. | Unit/Local (`vitest`) |
| **P2-F02 (`order_cancel`)** | 1. Cancel specific order/invoice restores stock, creates `return`/`adjustment` stock movement, voids invoice, and credits customer ledger.<br>2. Multiple open orders without ID -> `needs_clarification`.<br>3. Missing cancel intent in `ctx.userMessage` -> rejected. | Unit/Local + PostgreSQL 16 |
| **P2-F03 (`order_add_item`)** | 1. Add item to existing open order updates order/invoice totals, GST, stock, and ledger atomically.<br>2. Concurrent duplicate `order_add_item` with same `messageId` replays once; changed item triggers `CONFLICT`.<br>3. Insufficient stock rolls back cleanly. | PostgreSQL 16 (3 connections) + Local |
| **P2-F04 (`customer.ledger` / `advance`)** | 1. Lookup by customer UUID succeeds.<br>2. Ambiguous name (`"Rahul"`) returns `needs_clarification` instead of `all[0]`. | Unit/Local |
| **P2-F05 (History scoping)** | 1. Turn 1 mentions `Priya`; Turn 2 `"Give her the same order again"` scopes `matchedCustomer` to `Priya` for Geniffy.<br>2. Turn 2 `"Do it again"` still fails closed on payment/order authorization. | Unit/Local |
| **P2-F06 (`createOrderTransaction` errors)** | Invalid product UUID or cross-shop customer ID returns `400`/`404`, never `500`. | API Route Test |
| **P2-F07 (`POST /api/orders` replay)** | Replaying `POST /api/orders` with same `idempotencyKey` returns `200` and does NOT insert duplicate `activityLogs`. | API Route Test |
| **P2-F08 (`report.daily_collections`)** | Summary text matches sum of `todaysCollections` rather than `kpis.totalOutstanding`. | Unit/Local |
| **P2-F09 (`ZodError` formatting)** | Invalid tool args return clean human-readable message, no raw JSON stack/array. | Unit/Local |
