// Who is acting in the merchant dashboard, resolved at the edge from the web session (specs/08 §2).
// The database still enforces tenancy with RLS; these checks add the role rules RLS cannot express.
import { AppError } from "@maple/contracts";
import type { DbActorContext } from "@maple/db";

export type MemberRole = "OWNER" | "MANAGER" | "STAFF";

export interface MerchantActor {
  readonly userId: string;
  readonly merchantIds: readonly string[];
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

export function merchantDbContext(actor: MerchantActor): DbActorContext {
  return { kind: "merchant_user", userId: actor.userId, merchantIds: actor.merchantIds, actorKey: `user:${actor.userId}` };
}
