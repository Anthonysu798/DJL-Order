-- 0046 · When a store's position was last looked up. Google's terms allow keeping a Geocoding API position used by many
-- people for at most 30 days (Service Specific Terms §6.3), so the worker looks each one up again before that.
-- NULL = never looked up with Google (seeded, or saved while the mock was in use). Forward-only.
ALTER TABLE stores ADD COLUMN located_at timestamptz;
