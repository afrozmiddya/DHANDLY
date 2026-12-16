# DHANDLY — Local Language & Customer Memory Audit

**Date:** 2026-12-16  
**Branch:** `fix/p0-remediation-phase-1`  
**Commit:** `3e42b5efbe88cbdcb9b522a7e4dc1d6265b0d498`

---

## 1. Local Language Support Audit

| Feature | Current Status | Relevant Files & Functions | Evidence & Limitations | Required Changes |
|---|---|---|---|---|
| **Translation / i18n System (`en`, `bn`, `hi`)** | **NOT IMPLEMENTED** | None | No translation files, locale provider, or i18n dictionary exists in `src/`. | Create `src/lib/i18n/` with `en`, `bn`, `hi` dictionaries and React context/hook. |
| **Language Selector & Persistence** | **NOT IMPLEMENTED** | `src/components/StructuredModules.tsx` (`SettingsModule`), `src/app/api/settings/route.ts` | No language selector in UI; no `language` column in `shops` or `business_settings`. | Add language selector in Settings/Header; persist preference in DB/settings & localStorage/cookie. |
| **Locale-Aware Formatting** | **PARTIALLY IMPLEMENTED** | `DhandlyWorkspace.tsx`, `ErpModules.tsx`, `StructuredModules.tsx` | Hardcoded `toLocaleString("en-IN")` for INR; no locale-aware date/number helper. | Create `formatCurrency`, `formatDate`, `formatNumber` helpers respecting `en`/`bn`/`hi`. |
| **AI Assistant Language** | **NOT IMPLEMENTED** | `src/lib/ai/engine.ts` | System prompt is English-only; does not instruct Gemini to reply in user's selected language. | Pass `language` (`en` \| `bn` \| `hi`) into `runBusinessAssistantTurn` and system prompt. |
| **Localized PDFs** | **NOT IMPLEMENTED** | `src/app/api/invoices/[id]/pdf/route.ts` | Uses `pdf-lib` `StandardFonts.Helvetica`, which cannot render Bengali or Hindi Unicode glyphs. | Embed a Unicode-compatible font (e.g., Noto Sans Bengali / Devanagari) or document font limitation. |

---

## 2. Separate Customer Memory (Geniffy) Audit

| Feature | Current Status | Relevant Files & Functions | Evidence & Limitations | Required Changes |
|---|---|---|---|---|
| **One Geniffy Space per Shop** | **VERIFIED** (Code + Mocked) / **BLOCKED** (Live) | `src/lib/geniffy/memory.ts` (`client.space(params.spaceId)`) | Each shop has its own `geniffy_space_id`. Live API `BLOCKED` in sandbox. | Preserve architecture; add edge-case tests. |
| **Customer Separation** | **VERIFIED** (Code + Mocked) | `src/lib/geniffy/memory.ts` (`buildCustomerProjectLabel`, `buildCustomerMemoryTag`, `filterScopedMemories`) | Tags `[customer:<id>]` and `labels.project = customer_<id>`; strips other customers' lines. | Add tests for similar names, missing customerId, and cross-shop same-name customers. |
| **Save, Retrieve & Correct Lifecycle** | **VERIFIED** (Code + Mocked) / **BLOCKED** (Live) | `src/lib/geniffy/memory.ts`, `src/lib/ai/engine.ts`, `src/lib/ai/tools.ts` | `retrieveScopedMemory()` runs before AI/tools; `saveCustomerMemory()` & `correctCustomerPaymentMemory()` update Geniffy. | Add negative/error-handling tests (Geniffy timeout/failure). |
| **PostgreSQL Financial Authority** | **VERIFIED** (Code + PGlite) | `src/lib/ai/tools.ts`, `supabase/migrations/0001`–`0015` | Balances, prices, stock, and orders come from PostgreSQL; repeat orders require confirmation. | Preserve strict separation. |

---

## 3. Proposed Implementation Plan (Awaiting Approval)
1. **Phase 2 (Local Language Support):**
   - Add `src/lib/i18n/translations.ts` (`en`, `bn`, `hi`) + `src/lib/i18n/context.tsx` + `src/lib/i18n/format.ts`.
   - Add language selector in `DhandlyWorkspace.tsx` / `SettingsModule` with persistence.
   - Update `src/lib/ai/engine.ts` and `src/app/api/chat/route.ts` to accept and honor `language` (`en` | `bn` | `hi`).
2. **Phase 3 (Customer Memory Hardening):**
   - Add edge-case unit tests in `tests/` for similar customer names, missing/invalid customer IDs, Geniffy API failures, and cross-shop isolation.
3. **Phase 4–6 (Testing, Docs & Final Gate):**
   - Run `typecheck`, `lint`, `test`, `build`, and write `docs/LOCAL_LANGUAGE_AND_CUSTOMER_MEMORY_IMPLEMENTATION_REPORT.md`.
