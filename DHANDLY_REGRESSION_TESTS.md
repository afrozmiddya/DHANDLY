# DHANDLY — Phase 1.4.2 Regression Test Matrix

- **Branch:** `fix/p0-remediation-phase-1`
- **Code Commit:** `84e316f70a64ece1f8da1b5e23bb1d76a766737a`
- **CI Run:** `https://github.com/afrozmiddya/DHANDLY/actions/runs/49470592486` (`PostgreSQL 16.16`, 3 independent `pg.Client` connections)

| Test Suite | Passed | Skipped | Environment | Key Coverage |
|---|---:|---:|---|---|
| `tests/postgres-concurrency.test.ts` | 8 | 0 | CI PostgreSQL 16.16 (3 TCP connections) | Concurrent `record_payment_tx` & `create_product_return_tx`, competing over-returns, multi-item GST/discount/advance invoice recalculation, forced-failure rollback, `create_order_tx` retry, missing/cross-op key rejection, **payload fingerprint conflict (order/payment/customer)**, **`chat_request_locks` 3-connection race & shop isolation** |
| `tests/postgres-integration.test.ts` | 6 | 0 | PGlite PostgreSQL 19.0 & CI PostgreSQL 16.16 | Full migration chain `0001 -> 0002 -> 0003 -> 0004 -> 0005`, RPC signatures/grants, cross-shop rejection |
| `tests/p0-financial-safety.test.ts` | 19 | 0 | Local store + AI tools + `/api/chat` | Payment & order authorization fail-closed checks, multi-amount disambiguation, `POST /api/chat` missing `messageId` -> `400`, `appendChatMessage` retry dedup, `messageId` return idempotency, **Phase 1.4.2 `idempotentReplay` side-effect skip & payload conflict** |
| `tests/dhandly.test.ts` | 12 | 0 | Local unit/workflow | Core calculator, chat, inventory, orders, settings |
| `tests/erp-upgrade.test.ts` | 10 | 0 | Local ERP suite | Customer directory, suppliers, purchases, returns, invoice PDF |
| `tests/live-ai-geniffy.test.ts` | 0 | 2 | Requires `LIVE_VERIFY=true` + live keys | Skipped in offline/CI runs |
| **Total** | **55** | **2** | **CI `npm test`** | **5/6 suites passed, 1 live-key suite skipped** |
