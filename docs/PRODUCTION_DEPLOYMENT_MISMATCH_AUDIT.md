# DHANDLY — Production Deployment Mismatch Audit (Read-Only)

**Date:** 2026-12-16  
**Production URL:** https://dhandly.vercel.app  
**Default Branch (`main`):** `2b25b64acc18e9fbed06ca26f7238fd6608c0abb`  
**Feature Branch (`fix/p0-remediation-phase-1`):** `3e42b5efbe88cbdcb9b522a7e4dc1d6265b0d498` (local HEAD)

---

## 1. Deployment & Environment Evidence
- **Deployed Git Commit SHA on Vercel:** `UNVERIFIED` — Vercel CLI / Vercel Dashboard API access is unavailable in this sandbox.
- **Vercel Production Branch & Env Vars (`AI_PROVIDER`, `AI_MODEL`):** `UNVERIFIED` — Cannot inspect Vercel project settings or environment variables from the sandbox.
- **Production Database Migrations:** `UNVERIFIED` — Direct read-only Supabase connection is blocked in the sandbox.

---

## 2. Local Code Verification (`fix/p0-remediation-phase-1`)
- **Gemini Retry Logic (`src/lib/ai/engine.ts:751–763`):** Present on `fix/p0-remediation-phase-1` (3 attempts, `800ms`/`1600ms` backoff for `429`/`503`/`500`).
- **PR #1 (`fix/p0-remediation-phase-1` → `main`):** `main` (`2b25b64`) is behind `fix/p0-remediation-phase-1` (`3e42b5e`), which contains the Phase 1–4 financial safety, RBAC, idempotency, and Geniffy hardening work.

---

## 3. Verdict
**C. Production is running a different or unverified commit.**

*(Missing evidence: Vercel deployment commit SHA, Vercel production branch setting, and Vercel environment variables `AI_PROVIDER` / `AI_MODEL`.)*
