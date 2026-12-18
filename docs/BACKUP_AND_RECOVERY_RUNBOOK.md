# DHANDLY — Backup, Recovery & Operational Runbook

**Last Updated:** 2026-12-17  
**Branch:** `fix/p0-remediation-phase-1`

---

## 1. Database Backup & Point-in-Time Recovery (Supabase PostgreSQL)
- **Primary Store:** Supabase Managed PostgreSQL (`NEXT_PUBLIC_SUPABASE_URL`).
- **Backups:**
  - Automated daily logical backups enabled in Supabase Dashboard (`Database → Backups`).
  - Point-in-Time Recovery (PITR) is recommended on Pro+ plans for production workloads to recover to any second prior to an accidental mutation.
- **Pre-Migration Backup Protocol:**
  1. Before applying any new migration (`supabase/migrations/00xx_*.sql`), trigger a manual backup or snapshot in Supabase Dashboard.
  2. Export critical financial tables (`shops`, `customers`, `orders`, `order_items`, `invoices`, `invoice_items`, `payments`, `customer_ledger_entries`, `products`, `stock_movements`, `purchases`, `suppliers`, `expenses`) via `pg_dump` to encrypted offline storage.

## 2. Production Restore Procedure
1. **Isolate:** Enable maintenance / pause traffic or set `DHANDLY_ALLOW_LOCAL_DEMO=false` if emergency read-only protection is needed.
2. **Restore:** Restore to a new/staging Supabase project or PITR target timestamp in Supabase Dashboard.
3. **Verify Schema Readiness:** Execute `SELECT public.check_schema_readiness();` and confirm `ready: true`.
4. **Verify Financial Integrity:** Run `tests/postgres-concurrency.test.ts` against a disposable clone (`TEST_DATABASE_URL`) and verify `customer_balances` matches `SUM(debit - credit)` in `customer_ledger_entries`.
5. **Switch & Smoke Test:** Update connection/Vercel env if restoring to a new project and verify `GET /api/health` returns `dbConnected: true, schemaReady: true, redisReady: true`.

## 3. External Service Outage Behavior (Fail-Safe Guarantees)
- **Google Gemini Unavailable / Rate Limited / Timeout:**
  - `runGeminiToolLoop` performs bounded retries (max 3 attempts, exponential backoff + jitter, `Retry-After` respected, 25s timeout) **before** any tool call executes.
  - Auth/permission failures (`401`/`403`) map to `CONFIG_ERROR` (HTTP 503); `429`/capacity/timeout map to `SERVICE_UNAVAILABLE` (HTTP 503).
  - `failChatRequest` releases/marks the `chat_request_locks` record so retries do not deadlock and no partial DB mutations occur.
- **Geniffy Unavailable:**
  - `retrieveScopedMemory` and `saveCustomerMemory` degrade gracefully (`provider: "unavailable"`) while PostgreSQL remains authoritative for all balances, prices, stock, and order history.
- **Upstash Redis Unavailable:**
  - In `NODE_ENV=production`, `checkDistributedRateLimit` fails closed (returns `429`/`503`) to protect mutation/chat endpoints.
- **Secret Redaction:**
  - `redactProviderSecrets` strips `?key=...`, `AIza...`, and `sk-...` tokens before writing diagnostic logs.
