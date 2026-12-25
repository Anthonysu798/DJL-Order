// POST /v1/merchant/stores/{id}/members (08 §2): MANAGER+ invites STAFF; only an OWNER invites MANAGER or OWNER.
// Every invite is pending, whether or not the address already has an account, and is claimed when the invitee next
// verifies a sign-in/sign-up code for that address (72 h). Same answer either way: no account-existence oracle.
// The email goes out after commit (team.invite); its address is encrypted here and erased once it is sent.
import { AppError, type InviteInput, type InviteResponse } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { merchantDbContext, requireRecentAuth, requireRole, type MerchantActor } from "../access/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { encryptPii } from "../pii/index.ts";
import { INVITE_COLUMNS, inviteWire, maskEmail, type InviteRow } from "./teamRows.ts";
import { checkStoreGrant, loadTeamScope, requireTeamRole, type TeamDeps } from "./teamScope.ts";

export const INVITE_TTL_MS = 72 * 3_600_000;
export const MAX_OPEN_INVITES = 50;

export async function inviteMember(deps: TeamDeps, actor: MerchantActor, storeId: string, input: InviteInput, recentAuthAt: Date | null): Promise<InviteResponse> {
  requireRole(actor, storeId, "MANAGER");
  const email = deps.crypto.normalizeEmail(input.email);
  if (!email) throw new AppError("VALIDATION_FAILED", "Enter a valid email address", { fields: [{ path: "email", code: "invalid_format" }] });
  const emailHash = deps.crypto.destinationHash(email);
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const scope = await loadTeamScope(tx, actor, storeId);
    requireTeamRole(scope, input.role === "STAFF" ? "MANAGER" : "OWNER", `invite a ${input.role}`);
    if (input.role !== "STAFF") requireRecentAuth(recentAuthAt, now);
    const storeIds = checkStoreGrant(scope, input.role, input.store_ids);
    const open = await tx.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM merchant_invites WHERE merchant_id = $1 AND claimed_at IS NULL AND revoked_at IS NULL AND expires_at > $2",
      [scope.merchantId, now]);
    if ((open.rows[0]?.n ?? 0) >= MAX_OPEN_INVITES) throw new AppError("RATE_LIMITED", "Too many open invites. Revoke some first.", { retry_after_s: 3600 });
    // A newer invite for the same address replaces the older one.
    await tx.query(
      "UPDATE merchant_invites SET revoked_at = $3, email_enc = NULL WHERE merchant_id = $1 AND email_hash = $2 AND claimed_at IS NULL AND revoked_at IS NULL",
      [scope.merchantId, emailHash, now]);
    const { rows } = await tx.query<InviteRow>(
      `INSERT INTO merchant_invites (id, merchant_id, email_hash, email_masked, role, store_ids, invited_by, expires_at, created_at, email_enc, locale)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, (SELECT locale FROM users WHERE id = $7)) RETURNING ${INVITE_COLUMNS}`,
      [uuidv7(now.getTime()), scope.merchantId, emailHash, maskEmail(email), input.role, storeIds, actor.userId,
        new Date(now.getTime() + INVITE_TTL_MS), now, encryptPii(deps.piiKey, email)]);
    const row = rows[0];
    if (!row) throw new AppError("INTERNAL", "Invite was not saved");
    await enqueueEffect(tx, { topic: "team.invite", aggregateId: row.id, effectKey: `team-invite:${row.id}`, payload: { invite_id: row.id }, availableAt: now });
    return { invite: inviteWire(row) };
  });
}
