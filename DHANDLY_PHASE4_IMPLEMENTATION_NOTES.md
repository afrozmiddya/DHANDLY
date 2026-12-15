# DHANDLY — Phase 4 Implementation Notes (Future Tasks)

> **Note:** None of these tasks were executed during the Phase 4 audit. They are queued for future implementation/operations batches.

| Task ID | Priority | Target Area / File | Required Change | Reason | Dependencies | Acceptance Criteria | Required Tests | Prod Approval? | Type |
|---|---|---|---|---|---|---|---|---|---|
| **P4-IMP-01** | **P1** | `src/app/api/health/route.ts` | Upgrade `schemaReady` check to verify `0003`–`0010` tables/columns/RPCs (e.g., `chat_request_locks`, `customer_ledger_entries`, `correct_payment_tx`) | Currently only checks `shops.select("id")` | None | `/api/health` returns `schemaReady: false` if any `0003`–`0010` object is missing | Vitest unit test mocking missing table/RPC | No (code) | Code change |
| **P4-IMP-02** | **P2** | `package.json`, `package-lock.json` | Pin `geniffy` to an exact semver instead of `"latest"` | Prevent non-deterministic installs | None | `package.json` has exact `geniffy` version | `npm install`, `npm run typecheck`, `npm test` | No (code) | Code change |
| **P4-IMP-03** | **P2** | `package.json`, `src/lib/ai/*` | Upgrade `ai@4.3.0` to patched version resolving transitive advisories (`QA-008`) | Security advisory remediation | None | `npm audit --omit=dev` clean; AI tool-calling intact | `npm test`, `live-ai-geniffy.test.ts` | No (code) | Code change |
| **P4-IMP-04** | **P0** | Supabase Production | Apply migrations `0003`–`0010` sequentially after backup | Production DB is behind branch | Backup + Approval | All 10 migrations applied & verified | Post-migration SQL checks | **Yes** | Operational action |
| **P4-IMP-05** | **P0** | Vercel Production | Configure `Supabase`, `Upstash`, `Gemini`, `Geniffy`, `NEXT_PUBLIC_APP_URL`, `DHANDLY_ALLOW_LOCAL_DEMO=false` | Required for production runtime | Approval | `/api/health` reports all integrations `true` | `/api/health` + smoke test | **Yes** | Configuration change |
| **P4-IMP-06** | **P0** | Supabase Auth | Rotate temporary demo account credentials (`QA-007`) | Prevent unauthorized access | Approval | Old demo passwords rejected | Auth login check | **Yes** | Operational action |
