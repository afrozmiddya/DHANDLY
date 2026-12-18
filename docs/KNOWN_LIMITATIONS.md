# DHANDLY — Known Limitations

1. **PDF Unicode Font Embedding (`BLOCKED` in sandbox):** `src/lib/pdf/invoice-pdf.ts` uses `StandardFonts.Helvetica`; `@pdf-lib/fontkit` + Noto Sans Bengali/Devanagari `.ttf` fonts require `npm install @pdf-lib/fontkit` in a network-enabled terminal.
2. **Secondary UI Screen Translations (`OPEN`):** `StructuredModules.tsx`, `ErpModules.tsx`, `ChatAssistant.tsx`, and `LandingPage.tsx` still contain hardcoded English strings.
3. **Live External Verification (`BLOCKED` in sandbox):** Live `https://dhandly.vercel.app/`, Geniffy (`LIVE_VERIFY=true`), Gemini, Upstash, and Supabase production checks require outbound network access.
4. **Multi-Connection Concurrency Tests (`NEEDS LIVE VERIFICATION`):** `tests/postgres-concurrency.test.ts` (17 tests) requires `TEST_DATABASE_URL` pointing to a real PostgreSQL instance.
