# DHANDLY — Phase 1.4.2 Implementation Report: Strict Message-Level Replay Protection

- **Branch:** `fix/p0-remediation-phase-1`
- **Code Commit SHA:** `84e316f70a64ece1f8da1b5e23bb1d76a766737a`
- **CI Verification Run:** [GitHub Actions Run #49470592486](https://github.com/afrozmiddya/DHANDLY/actions/runs/49470592486) (`PostgreSQL 16.16`, `conclusion: success`)
- **Verdict:** **PASS** (Phase 1.4.2 complete; 0 P0 financial safety defects remaining on `fix/p0-remediation-phase-1`)

---

## 1. Key Derivation & AI Argument Independence

- `deriveMessageScopedKey(ctx, operation, explicitKey)` in `src/lib/ai/tools.ts` derives AI operation keys solely from `(shopId, messageId, operationType, seq)` where `seq` is a per-turn counter initialized on `toolCtx.operationCounters = {}` in `runBusinessAssistantTurn()`.
- AI-extracted arguments (`customer`, `amount`, `items`, `quantity`, `method`) are **never** included in the idempotency key. If a retry causes the LLM to interpret different arguments for the same `messageId`, the derived key collides with the original key and triggers a payload fingerprint conflict.
- Explicit idempotency keys from trusted internal callers are preserved.

## 2. Atomic Payload Fingerprint Protection

- Migration `supabase/migrations/0005_strict_replay_protection.sql` adds `payload_hash` and `updated_at` to `public.idempotency_keys`.
- `create_order_tx`, `record_payment_tx`, `correct_order_item_tx`, and `create_product_return_tx` compute a canonical SHA-256 `payload_hash` inside PostgreSQL and compare it against any existing claimed row:
  - Same `(shop_id, key)` + same `operation` + same `payload_hash` -> returns stored result with `idempotentReplay: true`.
  - Same `(shop_id, key)` + different `payload_hash` -> raises `Idempotency conflict` (mapped to HTTP `409 CONFLICT` in `repository.ts` and `erp-repository.ts`).
  - Same `(shop_id, key)` + different `operation` -> fails closed.
  - Missing/empty `p_idempotency_key` -> fails closed.
- Local-store parity is implemented in `src/lib/db/local-store.ts`, `src/lib/db/repository.ts` (`computePayloadHash`, `checkLocalIdempotency`, `saveLocalIdempotency`), and `src/lib/db/erp-repository.ts`.

## 3. Persistent Request-Level Replay Protection

- `public.chat_request_locks` (`PRIMARY KEY (shop_id, message_id)`) provides cross-instance coordination without in-memory locks.
- `runBusinessAssistantTurn()` in `src/lib/ai/engine.ts` requires `messageId`, calls `claimChatRequest` before invoking Gemini, returns cached `response_json` when `status === 'completed'`, blocks concurrent duplicates while `status === 'processing'`, and records `completeChatRequest` / `failChatRequest` on turn completion or failure.
- Side effects (`logActivity`, Geniffy memory saves/corrections) are skipped in `src/lib/ai/tools.ts` when `idempotentReplay === true`.
