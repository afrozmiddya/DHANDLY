# DHANDLY — Phase 1 Regression & Concurrency Test Matrix

- **Branch:** `fix/p0-remediation-phase-1`
- **Final Code Commit SHA:** `d8fe5f99d2a8a1cb62894c6fe2c8f32e3fe6a16b`
- **CI Run:** `https://github.com/afrozmiddya/DHANDLY/actions/runs/49477182629` (`PostgreSQL 16.16`, 3 independent `pg.Client` connections)

| Test Suite | Passed | Skipped | Environment | Verified Scenarios |
|---|---:|---:|---|---|
| `tests/postgres-concurrency.test.ts` | 13 | 0 | CI PostgreSQL 16.16 (3 TCP connections) | 1. Payment idempotency under 3-conn concurrency; 2. Return idempotency & competing over-return limits; 3. Multi-item GST/discount/advance recalculation; 4. Forced-failure rollback; 5. `create_order_tx` retry; 6. Missing & cross-op key rejection; 7. Payload fingerprint conflict (order/payment/customer); 8. `chat_request_locks` 3-conn race & cross-shop isolation; 9. Lease & fencing ownership + expired-lease rejection before & after reclaim + fail-closed mutation recovery; 10. Concurrent expense idempotency & conflict; 11. Atomic customer creation rollback & retry; 12. Repeat-order confirmation replay & conflict; 13. **Concurrent claim-vs-mutation race after lease expiry** |
| `tests/postgres-integration.test.ts` | 6 | 0 | PGlite PostgreSQL 19.0 & CI PostgreSQL 16.16 | Full migration chain `0001 -> 0002 -> 0003 -> 0004 -> 0005 -> 0006`, `service_role`-only grants across all 9 RPCs, cross-shop isolation |
| `tests/p0-financial-safety.test.ts` | 21 | 0 | Local store + AI tools + `/api/chat` | Fail-closed payment/order authorization, multi-amount disambiguation, `POST /api/chat` `messageId` validation, `appendChatMessage` dedup, `messageId` return idempotency, `idempotentReplay` side-effect skip, lease fencing & expired-lease rejection, expense idempotency, atomic customer creation, repeat-order confirmation, **multi-turn conversation history context vs current-message-only authorization** |
| `tests/dhandly.test.ts` | 12 | 0 | Local unit/workflow | Core calculator, chat, inventory, orders (including duplicate-key retry with newly created customer), settings |
| `tests/erp-upgrade.test.ts` | 10 | 0 | Local ERP suite | Customer directory, suppliers, purchases, returns, invoice PDF |
| `tests/live-ai-geniffy.test.ts` | 0 | 2 | Requires `LIVE_VERIFY=true` + live keys | Skipped in offline/CI runs |
| **Total (CI)** | **62** | **2** | **CI `npm test`** | **5/6 suites passed, 1 live-key suite skipped (`live-ai-geniffy.test.ts` not live-verified here)** |
