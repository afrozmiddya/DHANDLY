# DHANDLY — Phase 2 Implementation Batch 1 Report

- **Repository:** `https://github.com/afrozmiddya/DHANDLY.git`
- **Branch:** `fix/p0-remediation-phase-1`
- **Phase 1 Baseline Code Commit:** `d8fe5f99d2a8a1cb62894c6fe2c8f32e3fe6a16b`
- **CI PostgreSQL 16 Run:** [Run #49560615226](https://github.com/afrozmiddya/DHANDLY/actions/runs/49560615226) (`PostgreSQL 16.16 (Debian 16.16-1.pgdg13+1)`, `status: completed`, `conclusion: success`)

---

## 1. Files Inspected
- `src/app/api/customers/[id]/route.ts`
- `src/lib/db/erp-repository.ts` (`updateCustomerDetails`, `listCustomersWithAdvances`, `listCustomerLedger`)
- `src/lib/ai/authorization.ts`
- `src/lib/ai/tools.ts`
- `src/lib/ai/engine.ts`
- `DHANDLY_PHASE_2_AUDIT.md`, `DHANDLY_PHASE_2_PLAN.md`, `DHANDLY_PHASE_2_TEST_MATRIX.md`

---

## 2. Files Modified / Added & Individual Push Status

Every file was committed and pushed individually to `origin/fix/p0-remediation-phase-1`:

| File | Change | Commit SHA | Push Status |
|---|---|---|---|
| `src/lib/ai/authorization.ts` | Added `validateCustomerUpdateAuthorization` | `8e2f60a609eaaa019c7237667cad9cf49a74910d` | Pushed to `origin/fix/p0-remediation-phase-1` |
| `src/lib/ai/tools.ts` | Fixed `execCustomerAdvanceGet` & `execCustomerLedgerGet` (`resolveCustomer` + UUID + disambiguation + shop check); added `CustomerUpdateSchema` & `execCustomerUpdate` | `f6bc857fff16093d81ce672302e9030ca9ecd4d0` | Pushed to `origin/fix/p0-remediation-phase-1` |
| `src/lib/ai/engine.ts` | Registered `customer_update` in `GEMINI_FUNCTION_DECLARATIONS`, `executeNamedTool`, and OpenAI `tools` | `e707caea8ae935fe61d4dd5dd9d9234ad8c1d78f` | Pushed to `origin/fix/p0-remediation-phase-1` |
| `tests/phase2-batch1-customers.test.ts` | Added 12 regression scenarios covering UUID/name lookup, ambiguity, unknown, cross-shop, ledger, advance, update, invalid/missing fields, history-only rejection, and financial isolation | `f83f613c7fe8a0cfd8acde64813a3e91137f7a07` | Pushed to `origin/fix/p0-remediation-phase-1` |
| `DHANDLY_PHASE_2_BATCH_1_REPORT.md` | Batch 1 final report | *(this commit)* | Pushed to `origin/fix/p0-remediation-phase-1` |

---

## 3. Implementation Details
1. **`customer.ledger` & `customer.advance` (`src/lib/ai/tools.ts`):**
   - Replaced `listCustomersWithAdvances(shopId, query)` filtering with `resolveCustomer(ctx.shop.id, query)` so UUIDs, exact names, and phones resolve deterministically.
   - Ambiguous names return `needs_clarification` with `candidates` instead of silently selecting `all[0]`.
   - Verified `item.shop_id === ctx.shop.id` and kept both tools strictly read-only.
2. **`customer_update` AI Tool (`src/lib/ai/authorization.ts`, `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`):**
   - Reuses existing `updateCustomerDetails(ctx.shop.id, resolved.match.id, patch)` from `erp-repository.ts`.
   - Validates inputs with `CustomerUpdateSchema` (Zod) and enforces `validateCustomerUpdateAuthorization` against the **current** `ctx.userMessage` (rejecting pronouns/history-only references, questions, and missing update intent).
   - Blocks duplicate-name collisions and ambiguous customer matches with `needs_clarification`.
   - Logs `customer.update` in `activity_logs` without creating duplicate customers or altering financial balances.

---

## 4. Verification Results
- **Local:**
  - `npm run typecheck`: **PASS** (`tsc --noEmit`, 0 errors)
  - `npm test`: **51 passed | 15 skipped (66 total)** (`tests/phase2-batch1-customers.test.ts` 2/2 passed, `tests/p0-financial-safety.test.ts` 21/21, `tests/dhandly.test.ts` 12/12, `tests/erp-upgrade.test.ts` 10/10, `tests/postgres-integration.test.ts` 6/6; `postgres-concurrency.test.ts` 13 skipped locally without `TEST_DATABASE_URL`; `live-ai-geniffy.test.ts` 2 skipped)
  - `npm run lint`: **PASS** (0 warnings, 0 errors)
  - `npm run build`: **PASS** (26/26 routes compiled)
- **CI PostgreSQL 16.16 (Run `#49560615226`):**
  - `tests/postgres-concurrency.test.ts`: **13/13 passed**
  - `tests/postgres-integration.test.ts`: **6/6 passed**
  - `tests/phase2-batch1-customers.test.ts`: **2/2 passed**
  - `tests/p0-financial-safety.test.ts`: **21/21 passed**
  - `tests/dhandly.test.ts`: **12/12 passed**
  - `tests/erp-upgrade.test.ts`: **10/10 passed**
  - `tests/live-ai-geniffy.test.ts`: **2 skipped** (live API keys not configured in CI)
  - **Total CI:** **64 passed | 2 skipped (66 total)**

---

## 5. Remaining Phase 2 Defects (Excluded from Batch 1)
- `P2-F02`: Missing `order_cancel` / `invoice_cancel` AI tool.
- `P2-F03`: Missing `order_add_item` AI tool / RPC.
- `P2-F05`: Read-only history customer fallback for Geniffy scoping on pronoun follow-ups.
- `P2-F06..P2-F09`: `createOrderTransaction` 400/404 error mapping, `POST /api/orders` replay guard, `report.daily_collections` total, and `ZodError` formatting.
- `P2-OP-01`: Production Supabase migrations `0003`–`0006` pending release apply.

---

## 6. Safety Confirmation
- `main` branch was **not** modified or merged into.
- Vercel deployment was **not** triggered.
- Production Supabase database and live customer/financial records were **not** modified.
