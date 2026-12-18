-- 0016_user_language_preference.sql
-- Adds per-user language preference to shop_members (en | bn | hi) with safe default 'en'.

ALTER TABLE public.shop_members
  ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'en'
  CHECK (preferred_language IN ('en', 'bn', 'hi'));
