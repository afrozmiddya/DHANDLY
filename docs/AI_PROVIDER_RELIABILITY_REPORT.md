# DHANDLY — AI Provider Reliability Report

**Date:** 2026-12-16  
**Branch:** `fix/p0-remediation-phase-1`

---

## 1. Root Cause of Production Chat HTTP 500
- **Observed Error:** `POST https://dhandly.vercel.app/api/chat` returned HTTP 500 with `"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later."`
- **Root Cause:** External Google Gemini model capacity / high-demand error (`503`/`500`), not a DHANDLY code or database defect.

---

## 2. Retry, Backoff & Duplicate-Action Protection (`src/lib/ai/engine.ts:751–763`)
- **Transient Error Detection:** `res.status === 429 || res.status === 503 || res.status === 500`.
- **Bounded Retries:** Up to 3 attempts (`attempt = 0, 1, 2`) with `800ms` / `1600ms` backoff.
- **No Duplicate Business Actions:** Retries occur strictly around the Gemini HTTP request **before** any tool call (`GEMINI_FUNCTION_DECLARATIONS`) is executed. If all 3 attempts fail, `engine.ts` throws and `/api/chat` returns HTTP 500 without mutating PostgreSQL or Geniffy.

---

## 3. Alternative Provider Support
- **`AI_PROVIDER=openai` (`OPENAI_API_KEY`):** Already supported in `src/lib/ai/engine.ts` via `@ai-sdk/openai` using the exact same Zod-validated tools, `requireShopContext()`, and idempotency keys.

---

## 4. Stress-Test Readiness
- **Status:** **BLOCKED** for live Google Gemini until external model capacity stabilizes (or `AI_PROVIDER` / `AI_MODEL` is switched in Vercel by the user).
