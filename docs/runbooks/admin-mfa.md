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
   If anything is unfamiliar, take the role away (below) and follow specs/10 §5.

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

## Someone joins, changes job or leaves
Roles are given, changed and taken away in the console by an ADMIN: `/admin/access`, or the API below until that page has
the buttons. Each needs a second step from the last 5 minutes and a reason of at least 10 characters, writes an audit
row and emails every ADMIN. Nobody changes their own role, and the last ADMIN can't be demoted or removed.

| What | Call | Audit action |
|---|---|---|
| Give a role (`SUPPORT`, `OPS`, `FINANCE`, `ADMIN`) | `POST /v1/admin/staff` `{email, role, reason}` | `staff.grant` |
| Change it | `PUT /v1/admin/staff/{id}/role` `{role, reason}` | `staff.role` |
| Take it away | `POST /v1/admin/staff/{id}/revoke` `{reason}` | `staff.revoke` |

- **Joins:** give the role to their work address. An address without an account gets one. They sign in by email at the
  console and must set up a passkey or an authenticator before anything opens. Until then the role does nothing.
- **Leaves:** take the role away. Every session of theirs ends at once and their staff passkeys and authenticator are
  erased. If they come back, give the role again; they set up a second step anew.
- **Changes job:** change the role. It is read on every request, so it works on their next click.
- Keep at least two ADMINs: approvals, the reset above and these changes all need a second person.

Look at what was done: `/admin/audit` with action `staff.` (the row shows the address it came from).

### The first ADMIN, or when no ADMIN can get in
There is nobody to give the first role, so it is written with the app_system database login, once per environment. The
person must already have signed in once (so the account exists):

```sql
BEGIN;
INSERT INTO platform_roles (user_id, role) SELECT id, 'ADMIN' FROM users WHERE email = '<their address, lower case>' AND status = 'ACTIVE';
INSERT INTO audit_log (actor_kind, actor_id, action, target_kind, target_id, reason, request_id)
SELECT 'SYSTEM', 'runbook', 'staff.grant', 'user', id::text, '<who decided, and when>', 'runbook' FROM users WHERE email = '<their address, lower case>';
COMMIT;
```

Check that the first statement says `INSERT 0 1`. The same login takes a role away when no ADMIN is left to do it:
`UPDATE platform_roles SET revoked_at = now(), mfa_enrolled_at = NULL WHERE user_id = '<user id>';`, the two `DELETE`
lines and the session line from the reset above, and an audit row with action `staff.revoke`.

## Where the console answers
- `/v1/admin/*` answers 404 to anyone without a staff role, to staff before their second step (except the pages that set
  it up), and, when `ADMIN_IP_ALLOWLIST` is set on the api, to every address outside it. Staff who suddenly see "not
  found" everywhere are usually on another network: check the list before resetting anything.
- A person answering the second step more than ten times a minute, or a session making more than 600 requests a minute,
  is told to wait (`RATE_LIMITED`). The lock after five wrong codes is separate and longer.
