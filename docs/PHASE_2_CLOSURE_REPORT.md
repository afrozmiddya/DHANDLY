# DHANDLY — Phase 2 Closure Report

**Status:** `CLOSED WITH ACCEPTED LIMITATIONS`  
**Date:** 2026-12-16

## 1. Completed in Phase 2
- **i18n Dictionaries (`en`, `bn`, `hi`):** `src/lib/i18n/translations.ts` (`VERIFIED`).
- **Locale Formatting (`en-IN`, `bn-IN`, `hi-IN`):** `src/lib/i18n/format.ts` (`VERIFIED`).
- **User-Specific DB Persistence:** `supabase/migrations/0016_user_language_preference.sql`, `src/app/api/user/language/route.ts` (`GET` & `PATCH` scoped to `shop_id` + `user_id`), and `src/lib/i18n/context.tsx` (`VERIFIED` via `tests/user-language-api.test.ts`).
- **Workspace Language Switcher:** `src/components/DhandlyWorkspace.tsx` wrapped in `LanguageProvider` with `#dhandly-lang-select` (`VERIFIED`).
- **AI Language Propagation:** `src/lib/ai/engine.ts` and `src/app/api/chat/route.ts` pass `language` (`en` | `bn` | `hi`) into the system prompt (`VERIFIED` in code; live Gemini `BLOCKED` in sandbox).

## 2. Accepted Limitations / Remaining Work
- **PDF Unicode Font Embedding (`BLOCKED`):** `@pdf-lib/fontkit` installation is blocked in the network-restricted sandbox (`403 Forbidden` on `registry.npmjs.org`).
- **Secondary Screen Strings (`OPEN`):** `StructuredModules.tsx`, `ErpModules.tsx`, `ChatAssistant.tsx`, and `LandingPage.tsx` still contain hardcoded English strings.
