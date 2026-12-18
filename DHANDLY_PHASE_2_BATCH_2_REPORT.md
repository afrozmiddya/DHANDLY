# DHANDLY — Phase 2, Batch 2 Report: Safe Order / Invoice Cancellation

- **Repository:** `https://github.com/afrozmiddya/DHANDLY.git`
- **Branch:** `fix/p0-remediation-phase-1`
- **Latest Code Commit SHA:** `1984b6b5bf8b8c9b34d986dd250226b4fe340424`
- **CI PostgreSQL 16 Run:** [Run #49564275714](https://github.com/afrozmiddya/DHANDLY/actions/runs/49564275714) (`PostgreSQL 16.16 (Debian 16.16-1.pgdg13+1)`, `status: completed`, `conclusion: success`)

---

## 1. Files Changed / Added & Individual Push Status

Every file change was committed and pushed individually to `origin/fix/p0-remediation-phase-1`:

| File | Change | Commit SHA | Push Status |
|---|---|---|---|
| `supabase/migrations/0007_phase2_invoice_cancel_hardening.sql` | Hardened `cancel_invoice_tx` with required `p_idempotency_key`, SHA-256 `payload_hash`, linked `orders.status = 'cancelled'` sync, and `service_role`-only grant | `2554200187e1aa1363f0dbac754655181df68f2d` | Pushed |
| `src/lib/ai/authorization.ts` | Added `validateCancelAuthorization` (current-message intent, rejects questions/hypotheticals, requires explicit invoice/order number or unambiguous customer identity) | `cb8ced02426ac8c8b93484b379018a41aa868e3a` | Pushed |
| `src/lib/db/erp-repository.ts` | Required `idempotencyKey` in `cancelInvoice`, added `payload_hash` replay/conflict checks and linked order status sync | `4237b5229f55992f7f1b51fd0c8e880ac3acb5fa` | Pushed |
| `src/app/api/invoices/[id]/route.ts` | Passed `idempotencyKey` to `cancelInvoice` and skipped duplicate `logActivity` on replay | `5c437a03a7c3307e25422f541f52b1ef711e6d27` | Pushed |
| `src/lib/ai/tools.ts` | Added `InvoiceCancelSchema` and `execInvoiceCancel` (with safe disambiguation, lease fencing, and `invoice.cancel` idempotency); delegated already-cancelled vs replay check to `cancelInvoice` | `452ed2f44a12569360cb83014d889d28de2ad49a`, `c9c489f1a3e961dd1b39a48f4f6c1980d3b080ae` | Pushed |
| `src/lib/ai/engine.ts` | Registered `invoice_cancel` in Gemini & OpenAI tool declarations and `executeNamedTool` | `ccad44b0723c9b388d55e641be67f17fd114a030` | Pushed |
| `tests/postgres-integration.test.ts` | Applied `0007` and verified `service_role`-only `cancel_invoice_tx` privilege | `aef25f9df644b7b306dac727af69a886b76f9580` | Pushed |
| `tests/postgres-concurrency.test.ts` | Added Test 14: 3-connection concurrent cancellation, stock/ledger reversal, replay, conflict, already-cancelled, and cross-shop rejection | `fe3a49d5b1c6396722f5fc8704791e56c34aa5bf` | Pushed |
| `tests/phase2-batch2-cancel.test.ts` | Added regression tests for explicit/missing/ambiguous/wrong-customer/cross-shop/question/history-only cancellations | `90f0d4a7b54c6d0c6c12cac7736a3eb77979a5c6` | Pushed |
| `tests/erp-upgrade.test.ts` | Passed explicit `idempotencyKey` to `cancelInvoice` in Cases 8 & 9 | `1984b6b5bf8b8c9b34d986dd250226b4fe340424` | Pushed |
| `DHANDLY_PHASE_2_BATCH_2_REPORT.md` | Batch 2 report | *(this commit)* | Pushed |

---

## 2. Implementation Details
1. **Atomic & Idempotent Database Cancellation (`0007_phase2_invoice_cancel_hardening.sql`, `erp-repository.ts`):**
   - `cancel_invoice_tx` locks `public.invoices` (`FOR UPDATE`), rejects already-cancelled/void invoices, updates `invoices.status = 'cancelled'` + linked `orders.status = 'cancelled'`, restores product stock (`FOR UPDATE` + `stock_movements` audit rows), and posts a `customer_ledger_entries` `invoice_cancellation` credit without deleting any historical financial records.
   - Enforces lock-first `idempotency_keys` (`operation = 'invoice.cancel'`) with SHA-256 `payload_hash` (`shop_id`, `invoice_id`, `reason`).
2. **Safe AI Cancellation (`authorization.ts`, `tools.ts`, `engine.ts`):**
   - `execInvoiceCancel` resolves customer & invoice/order safely; if multiple active invoices match, returns `needs_clarification` listing them (never picks the first).
   - `validateCancelAuthorization` requires explicit cancellation intent and explicit target identification in `ctx.userMessage` (blocking questions, hypotheticals, and history-only pronouns).
   - Enforces `ensureActiveLease(ctx)` and derives message-scoped `can-...` keys via `deriveMessageScopedKey`.

---

## 3. Verification Results
- **Local:**
  - `npm run typecheck`: **PASS** (`tsc --noEmit`, 0 errors)
  - `npm test`: **53 passed | 16 skipped (69 total)** (`tests/phase2-batch2-cancel.test.ts` 2/2 passed; `postgres-concurrency.test.ts` 14 skipped locally without `TEST_DATABASE_URL`; `live-ai-geniffy.test.ts` 2 skipped)
  - `npm run lint`: **PASS** (0 warnings, 0 errors)
  - `npm run build`: **PASS** (26/26 routes compiled)
- **CI PostgreSQL 16.16 (Run `#49564275714`):**
  - `tests/postgres-concurrency.test.ts`: **14/14 passed** (3 independent `pg.Client` connections)
  - `tests/postgres-integration.test.ts`: **6/6 passed** (`0001`–`0007`)
  - `tests/phase2-batch2-cancel.test.ts`: **2/2 passed**
  - `tests/phase2-batch1-customers.test.ts`: **2/2 passed**
  - `tests/p0-financial-safety.test.ts`: **21/21 passed**
  - `tests/dhandly.test.ts`: **12/12 passed**
  - `tests/erp-upgrade.test.ts`: **10/10 passed**
  - `tests/live-ai-geniffy.test.ts`: **2 skipped** (live API keys not configured in CI)
  - **Total CI:** **67 passed | 2 skipped (69 total)**

---

## 4. Outstanding Risks & Safety Confirmation
- **Outstanding:** Production Supabase still awaits migrations `0003`–`0007` during release; remaining Phase 2 items (`order_add_item`, read-only history customer fallback for Geniffy, and P2 error-mapping/reporting polish) belong to later batches.
- **Confirmed:** `main`, Vercel deployment, and production Supabase were not modified.
