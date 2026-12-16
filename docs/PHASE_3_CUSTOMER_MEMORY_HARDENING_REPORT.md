# DHANDLY — Phase 3 Customer Memory Hardening Report

**Status:** `VERIFIED` (Code & Mocked Tests) / `NEEDS LIVE VERIFICATION` (Live Geniffy API)  
**Date:** 2026-12-16

## 1. Architecture Preserved
- **One Geniffy space per shop:** `client.space(params.spaceId)` (`shop.geniffy_space_id`) in `src/lib/geniffy/memory.ts`.
- **Customer-level separation:** `project: customer_${customerId}`, `[customer:${customerId}]` tag, and `filterScopedMemories()` stripping other customers' tags (and stripping all customer tags when `targetCustomerId` is unset).
- **Pre-action retrieval:** `src/lib/ai/engine.ts` calls `retrieveScopedMemory()` before AI model/tool execution.
- **PostgreSQL authority:** `src/lib/ai/tools.ts` (`order.repeat`) fetches historical orders, prices, stock, and balances from PostgreSQL and requires confirmation before execution.

## 2. Automated Test Coverage
- `tests/dhandly.test.ts`: Mocked Geniffy save, retrieve, customer isolation, and payment correction (`VERIFIED`).
- `tests/i18n-and-memory.test.ts`: Mocked Customer A vs Customer B isolation, Shop A vs Shop B isolation, unset `targetCustomerId` stripping, and Geniffy API failure handling (`VERIFIED`).
- `tests/live-ai-geniffy.test.ts`: Live Gemini + Geniffy cross-session & two-shop isolation (`SKIPPED` without `LIVE_VERIFY=true` — `NEEDS LIVE VERIFICATION`).

## 3. Consolidated Remaining Work
- `BLOCKED`: PDF Unicode fonts (`@pdf-lib/fontkit` + Noto Sans Bengali/Devanagari).
- `OPEN`: Secondary screen translations (`StructuredModules.tsx`, `ErpModules.tsx`, `ChatAssistant.tsx`, `LandingPage.tsx`).
- `NEEDS LIVE VERIFICATION`: Live Geniffy cross-session & two-shop isolation (`LIVE_VERIFY=true`), live Gemini/Upstash/Supabase, production migrations `0013`–`0016`, `tests/postgres-concurrency.test.ts` (`TEST_DATABASE_URL`), and 3-minute demo video recording.
