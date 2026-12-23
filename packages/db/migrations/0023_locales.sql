-- 0023 · Locales (M8, 07 §8, LEGAL-006). Adds Traditional Chinese and remembers the language each checkout ran in, so
-- receipts and order texts reach guests in that language (guest light users were always created as en-CA).
-- Forward-only. The list matches @maple/contracts LOCALE_CODES; a test compares them.

ALTER TABLE users DROP CONSTRAINT users_locale_check;
ALTER TABLE users ADD CONSTRAINT users_locale_check CHECK (locale IN ('en-CA', 'fr-CA', 'zh-Hans', 'zh-Hant'));

-- NULL for rows created before 0023 (notifications then fall back to the user's account locale).
ALTER TABLE checkouts ADD COLUMN locale text CONSTRAINT checkouts_locale_check CHECK (locale IN ('en-CA', 'fr-CA', 'zh-Hans', 'zh-Hant'));
