# DHANDLY — Phase 4 Rollout Runbook (Planning Only)

> **IMPORTANT:** This is a planning document only. **DO NOT** execute any step without explicit release-manager approval.

## 1. Pre-Release Checklist & Approval Checkpoint 1
- [ ] Confirm PR #1 (`fix/p0-remediation-phase-1` -> `main`) is reviewed and approved.
- [ ] Confirm maintenance window / low-traffic window with stakeholders.
- [ ] **Approval Gate 1:** Release manager approves backup + migration window.

## 2. Backup Verification
1. Trigger manual Supabase database backup / snapshot before any schema change.
2. Verify PITR (Point-in-Time Recovery) status in Supabase Dashboard.
3. Record backup timestamp and ID.

## 3. Pre-Migration Read-Only Checks
Run in Supabase SQL Editor (read-only):
1. Verify applied migrations / existing tables (`shops`, `platform_admins`).
2. Check for duplicate customer names per shop (required before `0009`):
   `SELECT shop_id, lower(name), count(*) FROM customers GROUP BY 1, 2 HAVING count(*) > 1;`
3. Check for duplicate `(shop_id, key)` in `idempotency_keys` (required before `0004`).

## 4. Migration Execution Order (`0003`–`0010`)
Execute sequentially in Supabase SQL Editor (or `supabase db push` if linked):
1. `0003_wholesale_erp_upgrade.sql` -> Verify `returns`, `purchases`, `customer_ledger_entries`.
2. `0004_p0_financial_safety_rpcs.sql` -> Verify `record_payment_tx`, `REVOKE ALL` from `anon`/`authenticated`.
3. `0005_strict_replay_protection.sql` -> Verify `chat_request_locks` + `payload_hash`.
4. `0006_phase1_final_closure.sql` -> Verify 10-arg `create_order_tx` and `create_expense_tx`.
5. `0007_phase2_invoice_cancel_hardening.sql` -> Verify `cancel_invoice_tx`.
6. `0008_phase2_add_order_item.sql` -> Verify `add_order_item_tx`.
7. `0009_phase3_financial_hardening.sql` -> Verify `correct_payment_tx` and `uq_customers_shop_lower_name`.
8. `0010_phase3_mandatory_idempotency.sql` -> Verify `set_opening_balance_tx` and `adjust_stock_tx` reject empty keys.
9. `0011_schema_readiness_check.sql` -> Verify `SELECT public.check_schema_readiness();` exists.
10. `0012_harden_schema_readiness_signatures.sql` -> Verify `check_schema_readiness()` exists.
11. `0013_harden_schema_readiness_catalog_oids.sql` -> Verify `check_schema_readiness()` exists.
12. `0014_harden_public_acl_check.sql` -> Verify `check_schema_readiness()` exists.
13. `0015_enforce_no_rpc_overloads.sql` -> Verify `SELECT public.check_schema_readiness();` returns `ready: true` with explicit no-overload enforcement.

## 5. Environment Configuration Sequence (Vercel Production)
Configure in Vercel Project Settings -> Environment Variables (**Production**):
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- `AI_PROVIDER=google`, `GEMINI_API_KEY` (and `AI_MODEL` if overriding)
- `GENIFFY_API_KEY`
- `NEXT_PUBLIC_APP_URL=https://dhandly.vercel.app`
- `DHANDLY_ALLOW_LOCAL_DEMO=false`

## 6. Credential Rotation Sequence
1. Rotate temporary demo account passwords (`QA-007`).
2. Confirm no test/demo credentials remain active in production `auth.users`.

## 7. Deployment Sequence & Approval Checkpoint 2
- **Approval Gate 2:** Release manager approves merging PR #1 into `main`.
1. Merge PR #1 into `main`.
2. Monitor Vercel Production build & deployment.

## 8. Post-Release Smoke Testing (Synthetic Data Only)
1. `GET https://dhandly.vercel.app/api/health` -> verify `integrations` all `true` and `schemaReady: true`.
2. Synthetic shop login, RBAC check (`owner`/`manager`/`staff`), customer/order/invoice/payment/return flow, PDF generation, Redis rate-limit 429 check, and `/admin` access.
3. Clean up synthetic test records if appropriate.

## 9. Rollback & Forward-Recovery Decisions
- **App-only regression:** Rollback Vercel deployment to previous production deployment.
- **Migration failure mid-sequence:** Stop immediately; do not proceed to next migration.
- **Potential Financial Data Loss:** Restoring a database snapshot/PITR **may discard financial transactions (orders, invoices, payments, ledger entries) created after the snapshot timestamp**.
- **Recovery Point Assessment & Reconciliation:** Before any destructive recovery, verify the backup timestamp, assess whether a **forward-fix SQL patch** is safer than snapshot restoration, and reconcile all post-snapshot transactions if restoration is unavoidable.
- **Explicit Approval:** Any destructive database restoration requires **explicit release-manager approval**.

## 10. Incident Response
- **Sev-1 (Data/Financial integrity):** Immediately disable mutating traffic / roll back Vercel deployment, preserve logs, and initiate Supabase PITR/snapshot recovery.
