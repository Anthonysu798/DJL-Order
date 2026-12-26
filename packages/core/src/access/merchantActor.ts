// Who is acting in the merchant dashboard, resolved at the edge from the web session (specs/08 §2).
// The database still enforces tenancy with RLS; these checks add the role rules RLS cannot express.
import { AppError } from "@maple/contracts";
import type { DbActorContext, StoreLimits } from "@maple/db";

export type MemberRole = "OWNER" | "MANAGER" | "STAFF";

export interface MerchantActor {
  readonly userId: string;
  readonly merchantIds: readonly string[];
  /** Merchants of which this person has only some stores: the database keeps the others from them too (0068). */
  readonly storeLimits?: StoreLimits;
  /** A store tablet acts as STAFF, whoever set it up. */
  readonly asStaff?: true;
  /** The caller's role for this store, or null when the store is not theirs. */
  roleFor(storeId: string): MemberRole | null;
}

const RANK: Readonly<Record<MemberRole, number>> = { STAFF: 1, MANAGER: 2, OWNER: 3 };

/** Not your store → 404 (no existence oracle); your store but too low a role → 403 ROLE_NOT_ALLOWED. */
export function requireRole(actor: MerchantActor, storeId: string, minimum: MemberRole): MemberRole {
  const role = actor.roleFor(storeId);
  if (!role) throw new AppError("NOT_FOUND", "Store not found");
  if (RANK[role] < RANK[minimum]) throw new AppError("ROLE_NOT_ALLOWED", `This action needs the ${minimum} role or higher`);
  return role;
}

export const RECENT_AUTH_MS = 10 * 60_000;

/** AGENTS §5 step-up: who may do this must also have proved it's them in the last ten minutes. An old or stolen session that
 *  could bring in another owner, or a tablet of its own, would walk around every other question of this kind (RT-032). */
export function requireRecentAuth(recentAuthAt: Date | null, now: Date): void {
  if (!recentAuthAt || now.getTime() - recentAuthAt.getTime() > RECENT_AUTH_MS) throw new AppError("STEP_UP_REQUIRED", "For your security, confirm it's you with a new code first.");
}

export function merchantDbContext(actor: MerchantActor): DbActorContext {
  return { kind: "merchant_user", userId: actor.userId, merchantIds: actor.merchantIds, ...(actor.storeLimits ? { storeLimits: actor.storeLimits } : {}), ...(actor.asStaff ? { role: "STAFF" } : {}), actorKey: `user:${actor.userId}` };
}
