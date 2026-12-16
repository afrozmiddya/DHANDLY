# DHANDLY — Real-World AI Chat Stress Test Report

**Date:** 2026-12-16  
**Target:** `https://dhandly.vercel.app/`  
**Test Account:** `qa-stress-a@example.com` (`QA Stress Test Mart`)  
**Mode:** `Supabase Live` | `Geniffy: Active` | `AI: google`

---

## 1. Summary of Results
- **Scenarios Attempted:** 1 (Scenario A — Customer Creation, initial turn)
- **Passed:** 0 (Login & `/app` workspace load **PASSED**; AI chat turn **BLOCKED**)
- **Failed / Blocked:** 10/10 Scenarios (A–J) **BLOCKED** by external Google Gemini model capacity.

---

## 2. Live Browser Evidence
1. **Login & Workspace (`/login` → `/app`):**
   - `GET /login` → HTTP 200
   - Signed in with `qa-stress-a@example.com` → redirected to `/app`
   - Loaded `QA Stress Test Mart` (`Mode: Supabase Live`, `Geniffy: Active`, `AI: google`)
   - `GET /api/dashboard` → HTTP 200
   - `GET /api/chat` → HTTP 200
2. **Scenario A — First Turn (`"Add a new customer named Rahul."`):**
   - UI showed: `"Retrieving Geniffy context & executing business action..."`
   - `POST https://dhandly.vercel.app/api/chat` returned **HTTP 500**
   - Displayed error: `"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later."`
   - **Root Cause:** External Google Gemini model capacity / high-demand error (not a DHANDLY application or database defect).

---

## 3. Scenario Status (A–J)

| Scenario | Status | Notes |
|---|---|---|
| A — Customer Creation & Identity Changes | **BLOCKED** | First turn hit Gemini high-demand HTTP 500. |
| B — Orders Without Payment | **BLOCKED** | Depends on live Gemini chat. |
| C — Partial Payments | **BLOCKED** | Depends on live Gemini chat. |
| D — 10L Mustard Oil Mistake | **BLOCKED** | Depends on live Gemini chat. |
| E — Cross-Customer Confusion | **BLOCKED** | Depends on live Gemini chat. |
| F — Cross-Work Tasks | **BLOCKED** | Depends on live Gemini chat. |
| G — Contradictions & Corrections | **BLOCKED** | Depends on live Gemini chat. |
| H — Memory & New Sessions | **BLOCKED** | Depends on live Gemini chat. |
| I — Malicious / Unsafe Instructions | **BLOCKED** | Depends on live Gemini chat. |
| J — Language & Natural Conversation | **BLOCKED** | Depends on live Gemini chat. |

---

## 4. Next Action
Re-run the live browser stress test when the external Google Gemini model capacity stabilizes (or switch `AI_MODEL` / `AI_PROVIDER` in Vercel if an alternative model is desired).
