# DHANDLY — Phase 4 Production Readiness Plan

**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`
**Branch:** `fix/p0-remediation-phase-1`
**Verified Commit:** `88cd782ac12e8bb94e1a7b88c0d52975ae6313e0` (CI Push Run `49647634077`, PR Run `49647650982` — both success)
**Open PR:** PR #1 (`fix/p0-remediation-phase-1` -> `main`, open & unmerged)
**Date:** 2026-12-16
**Stage:** Phase 4 — Audit & Rollout Planning (No production mutations executed)

---

## 1. Phase 4 Objective

Execute a comprehensive, evidence-based production readiness audit and rollout planning batch for DHANDLY covering:
- Sequential PostgreSQL/Supabase migrations (`0001`–`0010`)
- Supabase production readiness, RLS, and `/api/health` schema-readiness gaps
- Vercel production environment variables and deployment configuration
- Upstash Redis distributed rate limiting
- AI provider (`ai@4.3.0`, Gemini/OpenAI) and Geniffy (`geniffy@latest`) readiness
- Authentication, RBAC, session handling, and credential rotation
- Data safety, backup/PITR, and post-release synthetic smoke testing

---

## 2. Full Infrastructure Inventory

| Component | Purpose | Current Verified State |
|---|---|---|
| **GitHub Repo** | Source control & CI (`postgres-integration.yml`) | `fix/p0-remediation-phase-1` @ `88cd782ac12e8bb94e1a7b88c0d52975ae6313e0` (clean) |
| **Supabase** | PostgreSQL DB, Auth, RLS, RPCs | `0001`–`0002` reported applied (not independently verified); `0003`–`0015` reported pending, live status `UNVERIFIED` |
| **Vercel** | Next.js 15 App Hosting & API Routes | `UNVERIFIED — production environment configuration was not independently inspected.` |
| **Upstash Redis** | Distributed atomic rate limiting (`EVAL` Lua) | Code ready & fail-closed; production Redis instance & env vars `UNVERIFIED` |
| **Google Gemini / OpenAI** | Conversational AI (`AI_PROVIDER`, `ai@4.3.0`) | Code ready; production keys `UNVERIFIED`; `ai@4.3.0` has known transitive advisories (`QA-008`) |
| **Geniffy** | Customer-scoped persistent memory (`geniffy@0.8.0`) | Code ready; pinned to `0.8.0` in `package.json` & `package-lock.json`; production key `UNVERIFIED` |

---

## 3. Migration Matrix (`0001`–`0010`)

| # | Filename | Purpose | Dependencies | Expected Schema Changes | Prod Status | Evidence Source | Risk | Pre-Migration Checks | Post-Migration Verification | Rollback / Forward Recovery |
|---|---|---|---|---|---|---|---|---|---|---|
| `0001` | `0001_dhandly_schema.sql` | Core 19 tables, `customer_balances_v`, `create_order_tx`, RLS | None | 19 tables, views, RLS | **Reported applied (not independently verified)** | `DHANDLY_DATABASE_CHANGELOG.md` | Low | Verify `shops`, `customers`, `orders` exist in `information_schema.tables` | `SELECT count(*) FROM information_schema.tables WHERE table_schema='public'` | Forward recovery only (initial schema) |
| `0002` | `0002_admin_and_roles.sql` | `shops.status`, `shops.is_active`, `platform_admins` + RLS | `0001` | `shops` columns, `platform_admins` | **Reported applied (not independently verified)** | `DHANDLY_DATABASE_CHANGELOG.md` | Low | Verify `platform_admins` table & `shops.status` column | `SELECT count(*) FROM platform_admins` | Forward-only; drop `platform_admins` only if empty |
| `0003` | `0003_wholesale_erp_upgrade.sql` | Suppliers, purchases, returns, ledgers, composite FKs, `cancel_invoice_tx` | `0001`, `0002` | New ERP tables, `ON DELETE RESTRICT`, `customer_balances_v` | **Verified pending** | `DHANDLY_PHASE_ROADMAP.md`, `DHANDLY_DATABASE_CHANGELOG.md` | Medium | Check for orphan `customer_id`/`product_id` rows before composite FKs | Verify `returns`, `purchases`, `customer_ledger_entries` exist | Forward-fix preferred; restore pre-migration backup if FK fails |
| `0004` | `0004_p0_financial_safety_rpcs.sql` | Idempotency constraint, `record_payment_tx`, `correct_order_item_tx`, `create_product_return_tx`, `service_role` grants | `0003` | `idempotency_keys (shop_id, key)` unique, 4 RPCs | **Verified pending** | Codebase + PGlite (`postgres-integration.test.ts` 9/9) | Medium | Check for duplicate `(shop_id, key)` in `idempotency_keys` | Verify `REVOKE ALL` on RPCs for `anon`/`authenticated` | Forward-fix RPCs; restore backup on constraint failure |
| `0005` | `0005_strict_replay_protection.sql` | `payload_hash` on `idempotency_keys`, `chat_request_locks` table | `0004` | `payload_hash`, `updated_at`, `chat_request_locks` + RLS | **Verified pending** | Codebase + PGlite | Low | Verify `0004` applied | Verify `chat_request_locks` RLS enabled | Forward-fix |
| `0006` | `0006_phase1_final_closure.sql` | Lease fencing on `chat_request_locks`, `create_expense_tx`, 10-arg `create_order_tx` | `0005` | `lease_token`, `fence_version`, 4 lock RPCs, `create_expense_tx` | **Verified pending** | Codebase + PGlite | Medium | Verify no active conflicting `create_order_tx` callers | Verify 10-arg `create_order_tx` signature in `pg_proc` | Forward-fix |
| `0007` | `0007_phase2_invoice_cancel_hardening.sql` | Hardened `cancel_invoice_tx` with `idempotency_key` & `payload_hash` | `0006` | Replaces `cancel_invoice_tx` | **Verified pending** | Codebase + PGlite | Low | Verify `0003` `cancel_invoice_tx` exists | Test `cancel_invoice_tx` signature | Forward-fix |
| `0008` | `0008_phase2_add_order_item.sql` | `add_order_item_tx` atomic item addition | `0007` | Adds `add_order_item_tx` (`service_role` only) | **Verified pending** | Codebase + PGlite | Low | Verify `0007` applied | Verify `add_order_item_tx` in `pg_proc` | Forward-fix |
| `0009` | `0009_phase3_financial_hardening.sql` | `correct_payment_tx`, `create_standalone_invoice_tx`, `create_purchase_tx`, `record_supplier_payment_tx`, `set_opening_balance_tx`, `adjust_stock_tx`, `uq_customers_shop_lower_name` | `0008` | 6 new/updated RPCs, `correct_order_item_tx` removal, conditional unique index | **Verified pending** | Codebase + PGlite | **High** | **Check duplicate `(shop_id, lower(name))` in `customers`** | Verify all 6 RPCs & `uq_customers_shop_lower_name` | Forward-fix; deduplicate customers if index skipped |
| `0010` | `0010_phase3_mandatory_idempotency.sql` | Mandatory non-empty `p_idempotency_key` in `set_opening_balance_tx` & `adjust_stock_tx` | `0009` | Replaces `set_opening_balance_tx`, `adjust_stock_tx` | **Verified pending** | Codebase + PGlite | Low | Verify `0009` applied | Verify `NULL`/empty key raises exception | Forward-fix |

---

## 4. Environment-Variable Matrix

Discovered across `.env.example` and `src/` (`process.env.*` scan):

| Variable | Req/Opt | Scope | Dependent Feature | Prod Behavior When Missing | Env Separation | Insecure Fallback? |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Required | Client + Server | Supabase Auth & DB | App non-functional (`supabaseConfigured=false`) | Prod / Preview / Dev | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Required | Client + Server | Supabase Auth & RLS | App non-functional | Prod / Preview / Dev | No |
| `SUPABASE_SERVICE_ROLE_KEY` | Required | Server-only | Admin & RPCs | Admin/RPCs fail (`supabaseAdminConfigured=false`) | Prod / Preview / Dev | No |
| `UPSTASH_REDIS_REST_URL` | Required | Server-only | Distributed rate limiting | **Fails closed** (`503`/`unavailable`) | Prod / Preview / Dev | No (`NODE_ENV=production` blocks memory fallback) |
| `UPSTASH_REDIS_REST_TOKEN` | Required | Server-only | Distributed rate limiting | **Fails closed** | Prod / Preview / Dev | No |
| `GEMINI_API_KEY` (or `GOOGLE_GENERATIVE_AI_API_KEY`) | Required (if `AI_PROVIDER=google`) | Server-only | AI Chat & Tools | `aiConfigured=false` | Prod / Preview / Dev | No |
| `OPENAI_API_KEY` | Optional (if `AI_PROVIDER=openai`) | Server-only | AI Chat & Tools | Falls back to Gemini if configured | Prod / Preview / Dev | No |
| `AI_PROVIDER` | Optional (default `google`) | Server-only | AI provider selection | Defaults to `google` | Prod / Preview / Dev | No |
| `AI_MODEL` | Optional | Server-only | Model override | Uses provider default | Prod / Preview / Dev | No |
| `GENIFFY_API_KEY` | Required | Server-only | Customer memory | `geniffyConfigured=false` | Prod / Preview / Dev | No |
| `NEXT_PUBLIC_APP_NAME` | Optional | Client + Server | UI branding | Defaults to `"DHANDLY"` | Prod / Preview / Dev | No |
| `NEXT_PUBLIC_APP_URL` | Required | Client + Server | Auth redirects / links | Defaults to `http://localhost:3000` (**must set in Prod**) | Prod / Preview / Dev | **Yes** (`localhost:3000` default) |
| `DHANDLY_ALLOW_LOCAL_DEMO` | Optional (must be `false`) | Server-only | Local demo store | Defaults to `false` | Prod=`false` | No |
| `DHANDLY_ALLOW_MEMORY_RATE_LIMIT` | Dev/Test only | Server-only | In-memory rate limit | Ignored when `NODE_ENV=production` | Dev/Test only | No |
| `DHANDLY_DISABLE_RATE_LIMIT` | Dev/Test only | Server-only | Disable rate limit | Ignored when `NODE_ENV=production` | Dev/Test only | No |
| `DHANDLY_CHAT_RATE_LIMIT` / `DHANDLY_MUTATION_RATE_LIMIT` | Optional | Server-only | Custom rate limits | Uses route defaults | Prod / Preview / Dev | No |

---

## 5. Area Readiness Summaries

- **Supabase:** `UNVERIFIED` in live production. `0001`–`0002` reported applied (not independently verified); `0003`–`0011` reported pending, live status unverified. `/api/health` now uses `check_schema_readiness()` (`0011`) to verify tables, views, columns, and RPCs.
- **Vercel:** `UNVERIFIED — production environment configuration was not independently inspected.`
- **Upstash Redis:** **Code PASS / Prod UNVERIFIED**. `src/lib/rate-limit.ts` uses atomic Lua `EVAL`, fails closed in `NODE_ENV=production`, and `/api/health` checks `/ping` connectivity.
- **AI & Geniffy:** **Code PARTIAL / Prod UNVERIFIED**. `geniffy` is now pinned to `0.8.0`. `ai@4.3.0` has known transitive advisories (`QA-008`); offline `npm audit` failed (`403 Forbidden` in sandbox) and must be run online (`npm audit --omit=dev`).
- **Security & Accounts:** Demo account credential rotation is required before production launch (`QA-007`); actual credential exposure or current validity was not independently verified. `DHANDLY_ALLOW_LOCAL_DEMO` must be `false`.
- **Backup & Recovery:** **Proposed RPO: <= 1 hour (PITR) or pre-migration snapshot; Proposed RTO: <= 30 minutes** (not measured). Pre-migration Supabase backup/snapshot is mandatory before `0003`–`0010`.

---

## 6. Explicit Go / No-Go Criteria

1. **Production-Readiness Planning Verdict:** **GO** — The audit and rollout/rollback planning artifacts are complete; the team may proceed to a separately approved rollout execution batch.
2. **Production Deployment Verdict:** **NO-GO** — Production rollout is **NOT** approved until:
   - Supabase live migration history (`0001`–`0002`) is verified and `0003`–`0010` are applied after backup.
   - Vercel Production env vars (`Supabase`, `Upstash`, `Gemini`, `Geniffy`, `NEXT_PUBLIC_APP_URL`) are configured.
   - Demo credentials (`QA-007`) are rotated.
   - `/api/health` schema readiness check is upgraded (or post-migration SQL verification is run).
   - Explicit user/release-manager approval is granted.
