-- 0042 · Resetting a staff sign-in erases the authenticator's secret (security review 2026-12-22; ADM-001, SEC-015). Forward-only.
-- It used to be marked unconfirmed, so whoever held the lost phone and a sign-in passkey could confirm it again.
GRANT DELETE ON admin_totp TO app_system;
DELETE FROM admin_totp t WHERE t.confirmed_at IS NULL; -- resets made before this, and set-ups never finished: both start afresh
