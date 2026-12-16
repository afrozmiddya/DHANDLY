# DHANDLY — Release Checklist

- [x] `npm run typecheck` passed (exit code 0)
- [x] `npm run lint` passed (0 warnings/errors)
- [x] `npm test` passed locally (`12/14` files, `85 passed`, `19 skipped`)
- [x] `npm run build` passed (`27/27` static pages)
- [x] `docs/slides.pdf` (7 pages) & `docs/architecture.png` (labeled) created and visually verified
- [ ] Apply `supabase/migrations/0016_user_language_preference.sql` to production Supabase (requires user approval)
- [ ] Install `@pdf-lib/fontkit` + Noto Sans Bengali/Devanagari fonts in network-enabled terminal
- [ ] Run `LIVE_VERIFY=true npm test -- tests/live-ai-geniffy.test.ts` outside sandbox
- [ ] Run `TEST_DATABASE_URL=... npm test -- tests/postgres-concurrency.test.ts`
- [ ] Verify `https://dhandly.vercel.app/api/health`
- [ ] Record 3-minute demo video & submit Buildathon portal forms
