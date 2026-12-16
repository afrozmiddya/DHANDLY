# DHANDLY — Task 3: Production Dependency Security Investigation

**Repository:** `https://github.com/afrozmiddya/DHANDLY.git`  
**Branch:** `fix/p0-remediation-phase-1`  
**HEAD:** `909848f248468be038d9c7ac01495994742b7964`  
**Audit Command:** `npm audit --omit=dev --json`  
**Summary:** `10` total vulnerabilities (`0 critical`, `9 high`, `1 moderate`, `0 low`) across `552` production dependencies (`54` prod, `462` dev, `141` optional).

---

## 1. Complete Vulnerability Inventory

| Package | Installed | Vulnerable Range | Severity | Direct? | Dependency Path / Via | Advisory (GHSA) | Proposed Fix | Breaking? |
|---|---|---|---|---|---|---|---|---|
| `ai` | `4.3.19` | `<=5.0.206 \|\| 7.0.0-beta.0 - ...` | **High** | Yes | Direct; also `@ai-sdk/provider-utils`, `@ai-sdk/react`, `@ai-sdk/ui-utils`, `jsondiffpatch`, `zod` | `GHSA-rwvc-j5jr-mgvh` (`<5.0.52`) | `ai@7.1.7` | **Yes** (Major) |
| `@ai-sdk/google` | `1.2.22` | `<=2.0.76` | **High** | Yes | `@ai-sdk/provider-utils`, `zod` | Transitive | `@ai-sdk/google@4.0.141` | **Yes** (Major) |
| `@ai-sdk/openai` | `1.3.24` | `<=2.0.109` | **High** | Yes | `@ai-sdk/provider-utils`, `zod` | Transitive | `@ai-sdk/openai@4.0.136` | **Yes** (Major) |
| `@ai-sdk/provider-utils` | `2.2.8` | `<=3.0.27` | **High** | No | `ai` / `@ai-sdk/google` / `@ai-sdk/openai` | `GHSA-866g-f22w-33x8` (`<3.0.28`) | `ai@7.1.7` | **Yes** (Major) |
| `@ai-sdk/react` | `1.2.12` | `<=2.0.208` | **High** | No | `ai` | Transitive | `ai@7.1.7` | **Yes** (Major) |
| `@ai-sdk/ui-utils` | `1.2.11` | `*` | **High** | No | `ai` -> `@ai-sdk/react` | Transitive | `ai@7.1.7` | **Yes** (Major) |
| `jsondiffpatch` | `0.6.0` | `<=0.7.5` | **High** | No | `ai` | `GHSA-33vc-wfww-vjfv` (`<0.7.2`), `GHSA-j4fx-xxwh-2485` (`<0.7.6`) | `ai@7.1.7` | **Yes** (Major) |
| `zod` | `3.25.76` | `<4.6.6` | **High** | Yes | Direct + AI SDK packages | `GHSA-mrhx-c7xc-m3w5` (`<4.6.6`) | `zod@4.6.7` | **Yes** (Major) |
| `next` | `15.5.29` | `9.3.4-canary.0 - 16.3.0-preview.10` | **Moderate** | Yes | `node_modules/next/node_modules/postcss` | Transitive (`postcss`) | `next@16.5.2` | **Yes** (Major) |
| `postcss` | `8.4.31` | `<=8.5.22` | **High** | No | `next` -> `postcss` (nested) | `GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849` | `next@16.5.2` | **Yes** (Major) |

**Clean Production Subsystems (0 vulnerabilities):** `geniffy@0.8.0`, `@supabase/supabase-js@2.49.4`, `@supabase/ssr@0.6.1`, `pdf-lib@1.17.1` (PDF generation), and authentication/RBAC modules.

---

## 2. Duplicate Dependency Versions & Reachability Analysis

- **Duplicate `postcss`:**
  - `node_modules/postcss`: `8.5.35` (patched, not vulnerable).
  - `node_modules/next/node_modules/postcss`: `8.4.31` (nested inside `next@15.5.29`).
- **Reachability in DHANDLY `src/`:**
  - **Not Reachable (`jsondiffpatch`, `ai` file-upload whitelist, `postcss`):** Confirmed via source scan that `src/` has zero imports/usages of `jsondiffpatch`, `experimental_attachments` / `DataContent` file uploads, or runtime `postcss` CSS parsing on untrusted input (`postcss` runs at build time only).
  - **Low / Mitigated Runtime Risk (`zod@3.25.76`, `@ai-sdk/provider-utils@2.2.8`):** `zod` validates API inputs and AI tool schemas, and `@ai-sdk/provider-utils` handles LLM responses. Both are bounded by Upstash Redis rate limiting (`src/lib/rate-limit.ts`) and `/api/chat` request constraints, though `zod <4.6.6` (`GHSA-mrhx-c7xc-m3w5`) and `@ai-sdk/provider-utils <3.0.28` (`GHSA-866g-f22w-33x8`) remain present in the dependency tree.

---

## 3. Smallest Safe Remediation Strategy & Regression Plan

All 10 advisories require **SemVer major upgrades** (`ai` v4 -> v7, `@ai-sdk/*` v1 -> v4, `zod` v3 -> v4, `next` v15 -> v16). Blindly running `npm audit fix --force` before Phase 4 launch would break AI SDK tool calling, Gemini `thoughtSignature` handling, and Next.js 15 routing/linting.

**Recommended Staged Plan (Post-Phase 4 Launch):**
1. **Batch A (AI SDK + Zod):** Upgrade `ai`, `@ai-sdk/google`, `@ai-sdk/openai`, and `zod` in a dedicated PR; update `src/lib/ai/engine.ts` and `src/lib/ai/tools.ts` for v7/v4 APIs.
2. **Batch B (Next.js 16):** Upgrade `next` (`15.5.29` -> `16.x`) and migrate `next lint` to ESLint CLI.
3. **Required Regression Tests:** `npm run typecheck`, `npm test` (all 12 suites), `tests/live-ai-geniffy.test.ts` (`LIVE_VERIFY=true`, verifying Gemini tool calling + Geniffy `0.8.0`), `tests/p0-financial-safety.test.ts`, `tests/phase3-security-integrity.test.ts`, PDF generation smoke test (`/api/invoices/[id]/pdf`), and `npm run build`.
