# DHANDLY — Demo Blockers & Fixes

**Date:** 2026-12-16  
**Branch:** `fix/p0-remediation-phase-1`

## 1. Fixes Implemented
- **AI Provider Timeout, Retry-After & 503 Normalization (`src/lib/ai/engine.ts`):**
  - Added `AbortSignal.timeout(25000)` to Gemini `fetch()` calls so hung provider requests cannot hang indefinitely.
  - Added `Retry-After` header support + exponential backoff with jitter (`800 * 2^attempt + jitter`).
  - Normalized persistent `429`/`503`/`500` provider outages into `DhandlyError("AI assistant is temporarily busy. Please try again in a moment.", "SERVICE_UNAVAILABLE")` so `/api/chat` returns **HTTP 503** instead of raw HTTP 500.

## 2. Remaining Blockers
1. **Live Google Gemini Capacity:** Production `POST /api/chat` returned `"This model is currently experiencing high demand..."` during the live browser test.
2. **Production Deployment:** `fix/p0-remediation-phase-1` (including these fixes) is not yet pushed/deployed to Vercel production.
3. **Database Migration `0016`:** `supabase/migrations/0016_user_language_preference.sql` requires approval to apply to production Supabase.
4. **PDF Unicode Fonts:** `@pdf-lib/fontkit` requires `npm install @pdf-lib/fontkit` outside the sandbox.
