// list_saved_addresses (specs/06 §5.15, §7): label, city and postal prefix only. Street lines are encrypted and never
// leave the account through an agent; checkout and delivery quotes reference the address by id.
import { withActor } from "@maple/db";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";

export interface SavedAddressSummary {
  readonly address_id: string;
  readonly label: string | null;
  readonly city: string;
  readonly postal_prefix: string;
  readonly is_default: boolean;
}

export async function listSavedAddresses(deps: Pick<CommerceDeps, "pool">, userId: string): Promise<SavedAddressSummary[]> {
  return withActor(deps.pool, customerDbContext({ kind: "user", userId }), async (tx) => {
    const { rows } = await tx.query<SavedAddressSummary>(
      `SELECT id AS address_id, label, city, left(postal_code, 3) AS postal_prefix, is_default
         FROM addresses WHERE user_id = $1 AND archived_at IS NULL ORDER BY is_default DESC, created_at DESC LIMIT 20`, [userId]);
    return rows;
  });
}
