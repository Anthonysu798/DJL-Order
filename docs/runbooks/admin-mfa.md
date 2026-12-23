# Staff sign-in: authenticator problems

Staff sign in by email code, then with a passkey or a 6-digit authenticator code (ADM-001, SEC-015). A passkey is better: it can't be read out
over the phone or typed into a fake page. People add and remove their own at `/admin/access`.

## "Staff sign-in locked" email
Five wrong codes in a row lock the factor for 15 minutes. Each further lock doubles, up to a day; a right code resets it.
A lock is only possible after someone signed in with that person's email, so treat it as a possible break-in.

1. Call the person on a number you already have. Never ask by email.
2. It was them: they wait for the lock to end, or you reset below.
3. It was not them: run the reset, have them change their email password and check its recovery settings, then look at
   what the account did: `SELECT occurred_at, action, target_kind, target_id FROM audit_log WHERE actor_id = '<user id>' ORDER BY occurred_at DESC LIMIT 100;`
   If anything is unfamiliar, revoke the role (last section) and follow specs/10 §5.

## Reset (lost or replaced phone or laptop)
Done by **another** ADMIN after checking who is asking, by voice or in person: `/admin/access` → **Reset** beside the person, with
how you checked. It erases their authenticator and every passkey, signs them out everywhere, writes the audit row, and emails
every ADMIN and the person. If the lost device could open their mailbox, have them change that password first.

If no other ADMIN can get in, use the app_system database login:

```sql
BEGIN;
DELETE FROM admin_totp WHERE user_id = '<user id>';
DELETE FROM passkeys WHERE user_id = '<user id>';
UPDATE platform_roles SET mfa_enrolled_at = NULL WHERE user_id = '<user id>';
UPDATE web_sessions SET revoked_at = now() WHERE user_id = '<user id>' AND revoked_at IS NULL;
INSERT INTO audit_log (actor_kind, actor_id, action, target_kind, target_id, reason, request_id)
VALUES ('ADMIN', '<your user id>', 'admin.totp_reset', 'user', '<user id>', '<how you checked who they are>', 'runbook');
COMMIT;
```

They sign in by email again and set up a new passkey or authenticator at `/admin` within 5 minutes of that sign-in.

## Someone leaves
`UPDATE platform_roles SET revoked_at = now() WHERE user_id = '<user id>';` plus the session line and an audit row
(`admin.role_revoked`). The role is read on every request, so access ends at once. Keep at least two ADMINs: approvals
and this reset both need a second person.
