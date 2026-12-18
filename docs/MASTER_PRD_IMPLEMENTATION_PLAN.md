# DHANDLY — Master PRD Implementation Plan

**Plan Date:** 2026-12-17  
**Authoritative Specification:** `docs/MASTER_PRD.md` (Version 3.0)  
**Companion Audit:** `docs/MASTER_PRD_ALIGNMENT_AUDIT.md`  
**Branch Audited:** `fix/p0-remediation-phase-1` (`2b0197320384a560cca2cb93dec011d0c0163d16`)

---

## 1. Executive Summary

- **Overall PRD Alignment:** **60.0%** (`114 / 190` numbered requirements `Complete` & locally verified)
- **Requirements Audited:** `190` (`FR-001`–`FR-150`, `NFR-001`–`NFR-040`)
- **Status Breakdown:**
  - Complete (Locally Verified): `114` (`60.0%`)
  - Partial: `43` (`22.6%`)
  - Missing: `17` (`8.9%`)
  - Broken: `2` (`1.1%`)
  - Unverified (Requires Live External Services/DB): `14` (`7.4%`)
- **Findings by Severity:** `4` P0 (Critical), `9` P1 (High), `7` P2 (Medium), `3` P3 (Low)
- **Production Readiness Verdict:** **NO-GO** until P0/P1 gaps are closed and live PostgreSQL concurrency, Gemini tool-calling, Geniffy cross-session memory, and production smoke checks pass.

---

## 2. Implementation Workstreams & Tasks

### Workstream 1: Critical Security, RBAC & Confirmation Gates (P0)

#### `IMP-001` — Enforce RBAC & Rate Limiting on All Mutation Routes
- **Related PRD IDs:** `FR-005`, `FR-041`, `FR-097`, `NFR-003`, `NFR-004`, `NFR-021`
- **Priority:** **P0**
- **Problem Statement:** `POST /api/expenses` omits `requireShopRole`, allowing `staff` users to record business expenses. `POST /api/reminders` omits both `requireShopRole` and `enforceApiRateLimit`. `/api/user/language` omits rate limiting.
- **Root Cause / Evidence:** `src/app/api/expenses/route.ts:43-47`, `src/app/api/reminders/route.ts:21-24`, `src/app/api/user/language/route.ts:41-44`.
- **Expected Behavior:** `POST /api/expenses` enforces `requireShopRole(ctx, ["owner", "manager"])`; `POST /api/reminders` enforces `requireShopRole(ctx, ["owner", "manager", "staff"])` and `enforceApiRateLimit("mutation", ...)`; `/api/user/language` `PATCH` enforces rate limiting.
- **Files Likely Affected:** `src/app/api/expenses/route.ts`, `src/app/api/reminders/route.ts`, `src/app/api/user/language/route.ts`
- **Database Impact:** None.
- **Dependencies:** None.
- **Implementation Steps:**
  1. Add `requireShopRole(ctx, ["owner", "manager"])` to `POST /api/expenses`.
  2. Add `requireShopRole(ctx, ["owner", "manager", "staff"])` and `enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId)` to `POST /api/reminders`.
  3. Add `enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId)` to `PATCH /api/user/language`.
- **Acceptance Criteria:** `staff` receives `403 FORBIDDEN` on `POST /api/expenses`; rapid requests to `/api/reminders` and `/api/user/language` return `429`.
- **Automated Tests Required:** Extend `tests/phase3-security-integrity.test.ts` with role-denial and rate-limit tests for these routes.
- **Manual/E2E Verification:** Test with `staff` vs `manager` session in local/staging environment.
- **Risks & Rollback:** Low risk; ensure `staff` UI does not expect direct expense creation.

#### `IMP-002` — Restrict Platform Admin Access to Private Shop Financial Summaries
- **Related PRD IDs:** Section 3.3 (Platform Administrator), `NFR-004`, `NFR-005`
- **Priority:** **P0**
- **Problem Statement:** `GET /api/admin/overview` queries `activity_logs` across all shops and returns raw `summary` strings containing customer names, invoice totals, and payment amounts to platform admins.
- **Root Cause / Evidence:** `src/app/api/admin/overview/route.ts:54,62,79`.
- **Expected Behavior:** Platform admins receive only aggregate operational health counts and redacted/non-PII system audit events (e.g., `admin.*` actions or anonymized action counts), never private customer names or financial amounts.
- **Files Likely Affected:** `src/app/api/admin/overview/route.ts`, `src/components/AdminConsole.tsx`
- **Database Impact:** None.
- **Dependencies:** None.
- **Implementation Steps:**
  1. Filter/redact `activity_logs` in `GET /api/admin/overview` to exclude customer PII and financial amounts (or return `action_type` + `entity_type` + timestamp only for non-admin events).
  2. Update `AdminConsole.tsx` to render sanitized operational events.
- **Acceptance Criteria:** `GET /api/admin/overview` response contains zero customer names, phone numbers, or INR amounts.
- **Automated Tests Required:** Unit test verifying `GET /api/admin/overview` redacts customer/financial details.
- **Manual/E2E Verification:** Inspect `/admin` console payload in browser DevTools.
- **Risks & Rollback:** Low risk; purely tightens data exposure.

#### `IMP-003` — Add Explicit Confirmation Gates for Sensitive AI Financial Mutations
- **Related PRD IDs:** `FR-016`, `FR-036`, `FR-050`, `FR-091`, `NFR-029`, Business Rules 8 & 19
- **Priority:** **P0**
- **Problem Statement:** Only `order_repeat` enforces a 2-step server-side confirmation token (`needs_confirmation` -> `POST /api/chat`). High-impact financial mutations (`invoice_cancel`, `payment_correct`, `return_create`, and optionally `order_create` / `payment_record`) execute immediately when the LLM invokes the tool.
- **Root Cause / Evidence:** `src/lib/ai/tools.ts:812` (`needs_confirmation` used only in `execOrderRepeat`); `src/app/api/chat/route.ts:60-160` only handles `confirmRepeatOrder`.
- **Expected Behavior:** Destructive/corrective mutations (`invoice_cancel`, `payment_correct`, `return_create`, `order_correct`) and unconfirmed new orders (`order_create`) return `needs_confirmation` with a summary and `confirmationToken`, executing only after explicit user confirmation via `/api/chat`.
- **Files Likely Affected:** `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`, `src/app/api/chat/route.ts`, `src/components/ChatAssistant.tsx`
- **Database Impact:** None (uses existing `chat_messages.action_results` + `idempotency_keys`).
- **Dependencies:** None.
- **Implementation Steps:**
  1. Generalize `confirmRepeatOrder` in `POST /api/chat` to `confirmAction` (keeping backward compatibility for `confirmRepeatOrder`).
  2. Add `confirmExecute?: boolean` parameter to `invoice_cancel`, `payment_correct`, `return_create`, `order_correct`, and `order_create` (server-forced `false` inside `engine.ts` LLM loop).
  3. Update `ChatAssistant.tsx` confirmation card to display item/amount summary + Confirm / Cancel buttons for any `pendingConfirmation`.
- **Acceptance Criteria:** Calling `invoice_cancel` or `payment_correct` from LLM returns `needs_confirmation` without mutating DB; clicking Confirm executes atomically; clicking Cancel aborts without DB changes.
- **Automated Tests Required:** Unit + PGlite tests in `tests/p0-financial-safety.test.ts` verifying no mutation occurs before confirmation token submission.
- **Manual/E2E Verification:** Run Scenarios D, E, I in browser chat UI.
- **Risks & Rollback:** UX friction for `order_create` if too many clicks; keep UI confirm button 1-tap.

---

### Workstream 2: Gemini & AI Chat Reliability (P1)

#### `IMP-004` — Fix Gemini Model Default, Error Classification & Live E2E Test Harness
- **Related PRD IDs:** `FR-009`, `FR-139`, `NFR-016`, `NFR-017`, `NFR-036`, Section 7.2–7.4
- **Priority:** **P1**
- **Problem Statement:**
  1. `src/lib/ai/engine.ts:1033` defaults to `gemini-3.5-flash-lite`, which may hit capacity/availability issues depending on Gemini API rollout.
  2. `runGeminiToolLoop` (`engine.ts:752-776`) maps `429`/`503`/`500` to `SERVICE_UNAVAILABLE` (503), but maps `401`/`403`, quota exhaustion, and `TimeoutError` (`AbortSignal.timeout(25000)`) to generic `Error` -> HTTP 500.
  3. `tests/live-ai-geniffy.test.ts:22,33` omits the required `messageId` UUID parameter in `runBusinessAssistantTurn`, causing it to fail validation if run.
- **Root Cause / Evidence:** `src/lib/ai/engine.ts:740,752-776,1033`, `tests/live-ai-geniffy.test.ts:22-35`, `docs/AI_PROVIDER_RELIABILITY_REPORT.md`.
- **Expected Behavior:** Distinct `DhandlyError` mapping for auth/permission (`CONFIG_ERROR`), rate-limit/capacity/timeout (`SERVICE_UNAVAILABLE`), structured redacted server logging on provider errors, verified supported Gemini model in `.env` / `AI_MODEL`, and passing `live-ai-geniffy.test.ts`.
- **Files Likely Affected:** `src/lib/ai/engine.ts`, `src/lib/db/repository.ts` (error codes if needed), `tests/live-ai-geniffy.test.ts`, `.env.example`
- **Database Impact:** None.
- **Dependencies:** Valid `GEMINI_API_KEY` and outbound network access for live verification.
- **Implementation Steps:**
  1. Classify `401`/`403` -> `CONFIG_ERROR` (503, redacted log), `TimeoutError` / network errors -> `SERVICE_UNAVAILABLE` (503), and `429`/`500`/`503` -> `SERVICE_UNAVAILABLE` (503).
  2. Add structured redacted server-side diagnostic logging (`console.error` with API key stripped).
  3. Pass `messageId: randomUUID()` in `tests/live-ai-geniffy.test.ts`.
  4. Verify configured `AI_MODEL` against live Gemini `v1beta/models` endpoint.
- **Acceptance Criteria:** `tests/ai-provider-reliability.test.ts` covers 401, 403, 429, 503, and timeout; `LIVE_VERIFY=true npx vitest run tests/live-ai-geniffy.test.ts` passes against real Gemini.
- **Manual/E2E Verification:** Execute real chat turns in `/app` with live Gemini.
- **Risks & Rollback:** External Gemini model availability; keep `AI_MODEL` configurable via env var.

---

### Workstream 3: Geniffy Live Memory Verification (P1)

#### `IMP-005` — Verify Live Geniffy Cross-Session Recall, Customer Isolation & Memory Correction
- **Related PRD IDs:** `FR-011`, `FR-028`, `FR-141`–`FR-147`, `NFR-030`
- **Priority:** **P1**
- **Problem Statement:** Geniffy integration (`src/lib/geniffy/memory.ts`) is verified only with mocked `GeniffyClientLike` factories; live Geniffy API behavior (`space.briefing`, `space.context`, `memories.add`, `memories.list`, `memories.correct`) is unverified.
- **Root Cause / Evidence:** `tests/live-ai-geniffy.test.ts` skipped in sandbox; `docs/KNOWN_LIMITATIONS.md:3`.
- **Expected Behavior:** Real Geniffy spaces isolate shops, `[customer:<id>]` + `customer_<id>` labels isolate customers across sessions, and `correctCustomerPaymentMemory` updates stale payment memories.
- **Files Likely Affected:** `tests/live-ai-geniffy.test.ts`, `src/lib/geniffy/memory.ts` (if SDK response shapes differ)
- **Database Impact:** `geniffy_memory_refs` table in live Supabase.
- **Dependencies:** `IMP-004`, valid `GENIFFY_API_KEY`, outbound network access.
- **Implementation Steps:**
  1. Run `LIVE_VERIFY=true npx vitest run tests/live-ai-geniffy.test.ts` in a network-enabled environment.
  2. Add a live test case for `correctCustomerPaymentMemory` verifying `memories.correct` succeeds against the Geniffy API.
  3. Inspect `briefing` / `context` latency and adjust timeout/fallback if needed.
- **Acceptance Criteria:** Both live E2E tests in `tests/live-ai-geniffy.test.ts` pass with real `GENIFFY_API_KEY`.
- **Manual/E2E Verification:** Execute Scenario G (Repeat Order) across two separate browser sessions.
- **Risks & Rollback:** Geniffy API indexing delay (currently 2.5s wait in test).

---

### Workstream 4: Missing Core & Operational Endpoints (P1)

#### `IMP-006` — Add Delivery Status, Collection Status, Supplier Update, Purchase Return & Member Management APIs
- **Related PRD IDs:** `FR-004`, `FR-054`, `FR-083`, `FR-084`, `FR-092`, `FR-107`, `FR-108`, `FR-121`
- **Priority:** **P1** (Core ops) / **P2** (Purchase returns & date-range reports)
- **Problem Statement:** Several PRD-mandated workflows have no API endpoints or UI controls:
  - `PATCH /api/orders` for authorized delivery status updates (`FR-107`) and adding items (`FR-054`)
  - `PATCH /api/reminders` for collection status updates (`FR-108`)
  - `PATCH /api/suppliers` for updating supplier details (`FR-084`)
  - Purchase corrections/returns (`FR-083`, `FR-092`)
  - Shop member/staff management (`/api/members`, `FR-004`)
  - Date-range filtering (`from`, `to`) on `GET /api/dashboard` (`FR-121`)
- **Root Cause / Evidence:** `src/app/api/orders/route.ts`, `reminders/route.ts`, `suppliers/route.ts`, `purchases/route.ts`, `dashboard/route.ts`.
- **Expected Behavior:** Authorized endpoints + UI actions exist for each operation, backed by `shop_id`-scoped DB updates and `activity_logs`.
- **Files Likely Affected:** `src/app/api/orders/route.ts`, `src/app/api/reminders/route.ts`, `src/app/api/suppliers/route.ts`, `src/app/api/purchases/route.ts`, `src/app/api/dashboard/route.ts`, new `src/app/api/members/route.ts`, `src/lib/db/erp-repository.ts`, `src/lib/reports/service.ts`, `src/components/ErpModules.tsx`, `src/components/StructuredModules.tsx`
- **Database Impact:** Optional RPC/migration if purchase returns require atomic supplier ledger + stock reversal.
- **Dependencies:** `IMP-001`.
- **Implementation Steps:**
  1. Add `PATCH /api/orders` (delivery status update + `addOrderItem` support).
  2. Add `PATCH /api/reminders` (mark reminded/collected).
  3. Add `PATCH /api/suppliers` (update supplier contact/GSTIN/notes).
  4. Add `/api/members` (`owner`-only invite/role update/remove using Supabase Admin API + `shop_members`).
  5. Add `from`/`to` date-range params to `getDashboardSummary` & `GET /api/dashboard`.
  6. Add purchase return RPC & `POST /api/purchases/return` (or `PATCH /api/purchases`).
- **Acceptance Criteria:** All new endpoints enforce `requireShopContext`, `requireShopRole`, Zod validation, and `enforceApiRateLimit`.
- **Automated Tests Required:** Unit + PGlite tests for each new endpoint and purchase return atomicity.
- **Manual/E2E Verification:** Verify daily delivery/collection status toggles and date-range dashboard in `/app`.
- **Risks & Rollback:** Keep purchase return additive via new migration `0017`.

---

### Workstream 5: Localization & Unicode PDF Export (P1/P2)

#### `IMP-007` — Enable Unicode Bengali/Hindi PDF Rendering & Complete Report PDFs
- **Related PRD IDs:** `FR-124`, `FR-125`, `FR-126`, `FR-127`, `FR-129`
- **Priority:** **P1** (`FR-129` is currently **Broken**)
- **Problem Statement:** `src/lib/pdf/invoice-pdf.ts` embeds `StandardFonts.Helvetica` (WinAnsi only), which fails on Bengali/Devanagari characters, even though `@pdf-lib/fontkit` is installed. Additionally, only invoice PDFs exist; customer ledger, sales report, and dues report PDFs are missing.
- **Root Cause / Evidence:** `src/lib/pdf/invoice-pdf.ts:19-20`, `docs/KNOWN_LIMITATIONS.md:1`.
- **Expected Behavior:** Invoice, customer ledger, sales report, and dues report PDFs render English, Bengali, and Hindi Unicode text cleanly using bundled Noto Sans / Noto Sans Bengali / Noto Sans Devanagari `.ttf` fonts via `@pdf-lib/fontkit`.
- **Files Likely Affected:** `public/fonts/` (or `src/lib/pdf/fonts/`), `src/lib/pdf/invoice-pdf.ts`, new `src/lib/pdf/report-pdf.ts`, `src/app/api/customers/[id]/pdf/route.ts`, `src/app/api/reports/pdf/route.ts`
- **Database Impact:** None.
- **Dependencies:** None (`@pdf-lib/fontkit@1.1.1` is already in `package.json`).
- **Implementation Steps:**
  1. Bundle `NotoSans-Regular.ttf`, `NotoSansBengali-Regular.ttf`, `NotoSansDevanagari-Regular.ttf`.
  2. Register `fontkit` on `PDFDocument` and select/fallback font based on text script.
  3. Add customer ledger, sales report, and dues report PDF generators + authenticated API routes.
- **Acceptance Criteria:** Generating a PDF with Bengali (`রাহুল`) and Hindi (`राहुल`) customer/product names succeeds without WinAnsi errors and produces valid PDF bytes.
- **Automated Tests Required:** Vitest unit test generating PDFs with `en`, `bn`, and `hi` strings and verifying `%PDF-` header and non-empty output.
- **Manual/E2E Verification:** Open generated PDFs in browser/PDF viewer to verify glyph shaping.
- **Risks & Rollback:** Font file bundle size in Vercel serverless functions (~1–2 MB total, well within limits).

#### `IMP-008` — Complete Bengali & Hindi UI Translations in Secondary Components
- **Related PRD IDs:** `FR-132`, `FR-133`, `FR-140`
- **Priority:** **P2**
- **Problem Statement:** `StructuredModules.tsx`, `ErpModules.tsx`, `ChatAssistant.tsx`, and `LandingPage.tsx` still contain hardcoded English strings.
- **Root Cause / Evidence:** `docs/KNOWN_LIMITATIONS.md:2`, `Select-String` on `src/components/*.tsx` showing `useLanguage()` used only in `DhandlyWorkspace.tsx`.
- **Expected Behavior:** All primary and secondary UI modules use `useLanguage().t(...)` with complete `en`, `bn`, and `hi` keys.
- **Files Likely Affected:** `src/lib/i18n/translations.ts`, `src/components/ChatAssistant.tsx`, `src/components/StructuredModules.tsx`, `src/components/ErpModules.tsx`, `src/components/LandingPage.tsx`
- **Database Impact:** None.
- **Dependencies:** None.
- **Implementation Steps:**
  1. Extract hardcoded labels/buttons/placeholders/errors into `translations.ts` (`en`, `bn`, `hi`).
  2. Wire `useLanguage()` in the four components.
- **Acceptance Criteria:** Switching language to `bn` or `hi` translates all navigation, forms, tables, and chat controls.
- **Automated Tests Required:** Extend `tests/i18n-and-memory.test.ts` to assert key parity across `en`, `bn`, and `hi`.
- **Manual/E2E Verification:** Switch language in `/app` and inspect all tabs.
- **Risks & Rollback:** Low risk.

---

### Workstream 6: Production PostgreSQL Concurrency, Hardening & Ops Readiness (P0/P1/P2)

#### `IMP-009` — Run Live PostgreSQL Concurrency & Production Migration Verification
- **Related PRD IDs:** `FR-038`, `FR-056`, `FR-134`, `NFR-006`–`NFR-015`, `NFR-035`, `NFR-037`, Acceptance Criteria 21–33
- **Priority:** **P0** (Gate for Production Readiness)
- **Problem Statement:** `tests/postgres-concurrency.test.ts` (17 tests) was skipped (`TEST_DATABASE_URL` unset), and live Supabase migrations (`0001`–`0016`), Upstash Redis, and `https://dhandly.vercel.app/api/health` are unverified from the sandbox.
- **Root Cause / Evidence:** `npm test` output (`17 skipped`), `docs/LIVE_PRODUCTION_VERIFICATION.md`.
- **Expected Behavior:** All 17 PostgreSQL concurrency tests pass against real PostgreSQL; `GET /api/health` on production returns `dbConnected: true`, `schemaReady: true`, `redisReady: true`, `aiConfigured: true`, `geniffyConfigured: true`.
- **Files Likely Affected:** None (verification & deployment execution; any migration drift resolved via Supabase SQL).
- **Database Impact:** Verify `0001`–`0016` applied in production Supabase.
- **Dependencies:** `IMP-001`–`IMP-005` deployed; requires `TEST_DATABASE_URL`, network access, and explicit user approval for production deployment/migrations.
- **Implementation Steps:**
  1. Run `TEST_DATABASE_URL=<disposable-pg> npm test` outside sandbox.
  2. Verify Supabase production migration status (`0001`–`0016`) and `check_schema_readiness()`.
  3. **With explicit user approval**, deploy verified commit to Vercel and run `GET https://dhandly.vercel.app/api/health` + full browser E2E Scenarios A–J on a dedicated test shop.
- **Acceptance Criteria:** `0` failed, `0` skipped tests in `npm test`; `/api/health` reports all green; browser E2E Scenarios 1–10 pass.
- **Automated Tests Required:** `tests/postgres-concurrency.test.ts` (17/17 pass), `tests/live-ai-geniffy.test.ts` (2/2 pass).
- **Manual/E2E Verification:** Full smoke & browser E2E checklist.
- **Risks & Rollback:** Never run `postgres-concurrency.test.ts` against production DB (it drops/recreates `public` schema); use a disposable test Postgres instance only.

#### `IMP-010` — Add Explicit Request Body-Size Guards & Backup/Recovery Documentation
- **Related PRD IDs:** `NFR-020`, `NFR-038`, `NFR-039`
- **Priority:** **P2**
- **Problem Statement:** API routes lack explicit payload size limits (`NFR-020`), and the repository lacks a documented Supabase backup/PITR and incident recovery runbook (`NFR-038`, `NFR-039`).
- **Files Likely Affected:** `src/lib/api-response.ts` (or shared request parser helper), `docs/PRODUCTION_VERIFICATION_RUNBOOK.md` (or new `docs/BACKUP_AND_RECOVERY_RUNBOOK.md`).
- **Acceptance Criteria:** Oversized JSON bodies (>1 MB) rejected with `413`; backup/recovery runbook documented.

---

## 3. Dependency-Aware Execution Order

```text
[Parallel Batch A — Local Code & Security Fixes (No External Deps)]
  ├── IMP-001 (Route RBAC & Rate Limiting)          [P0]
  ├── IMP-002 (Admin Privacy / PII Redaction)       [P0]
  ├── IMP-003 (AI Confirmation Gates)               [P0]
  ├── IMP-007 (Unicode PDF & Report PDFs)           [P1]
  ├── IMP-008 (Secondary UI i18n Translations)      [P2]
  └── IMP-010 (Body-Size Limits & Recovery Docs)    [P2]
        │
        ▼
[Sequential Batch B — Operational Endpoints (Depends on IMP-001)]
  └── IMP-006 (Delivery/Collection/Supplier/Member/Purchase Return APIs) [P1/P2]
        │
        ▼
[Parallel Batch C — External Integration Fixes & Live Verification (Requires Network + Keys)]
  ├── IMP-004 (Gemini Error Classification & Live Gemini Test)           [P1]
  └── IMP-005 (Live Geniffy Recall, Isolation & Correction Test)         [P1] (after IMP-004)
        │
        ▼
[Sequential Gate D — Production Approval & Verification (Requires User Approval)]
  └── IMP-009 (Postgres Concurrency + Prod Migrations + Vercel Deploy + Smoke/E2E) [P0]
```

- **Blocked by External Credentials / Network:** `IMP-004` (live Gemini), `IMP-005` (live Geniffy), `IMP-009` (`TEST_DATABASE_URL`, live Supabase/Redis/Vercel).
- **Requires Explicit Production Approval:** Applying any missing migrations (`0001`–`0016`) to production Supabase, updating Vercel env vars, and deploying to `https://dhandly.vercel.app/`.

---

## 4. Definition of Done (PRD Compliance Gate)

DHANDLY may be declared **MASTER_PRD-aligned and production-ready** only when ALL of the following are verified:
1. All `4` P0 and `9` P1 gaps (`IMP-001` through `IMP-007`, `IMP-009`) are implemented and verified.
2. `npm run typecheck`, `npm run lint`, `npm run build`, and `npm test` pass with **0 failures** and **0 skipped tests** (including all 17 tests in `postgres-concurrency.test.ts` on a disposable real PostgreSQL instance and all tests in `live-ai-geniffy.test.ts`).
3. Live Gemini tool-calling and live Geniffy cross-session memory isolation pass against real APIs.
4. Production Supabase migrations (`0001`–`0016`) and `check_schema_readiness()` return `ready: true`.
5. `https://dhandly.vercel.app/api/health` confirms `dbConnected: true`, `schemaReady: true`, `redisReady: true`, `aiConfigured: true`, `geniffyConfigured: true`.
6. Browser E2E Scenarios 1–10 pass on an isolated test shop without financial, stock, or cross-tenant defects.
7. Any remaining P2/P3 limitations are explicitly documented in `docs/KNOWN_LIMITATIONS.md`.

---

## 5. Execution Log — Critical P0 Batch (`IMP-001`, `IMP-002`, `IMP-003`)

**Completed Date:** 2026-12-17
- **`IMP-001`:** **COMPLETED & LOCALLY VERIFIED** (`src/app/api/expenses/route.ts`, `src/app/api/reminders/route.ts`, `src/app/api/user/language/route.ts`).
- **`IMP-002`:** **COMPLETED & LOCALLY VERIFIED** (`src/app/api/admin/overview/route.ts`, `src/components/AdminConsole.tsx`).
- **`IMP-003`:** **COMPLETED & LOCALLY VERIFIED** (`src/lib/ai/confirmations.ts`, `src/lib/ai/tools.ts`, `src/lib/ai/engine.ts`, `src/app/api/chat/route.ts`, `src/components/ChatAssistant.tsx`).
- **Verification:** `npm run typecheck` (exit 0), `npm run lint` (0 warnings/errors), `npm test` (93 passed, 19 skipped), `npm run build` (exit 0).
