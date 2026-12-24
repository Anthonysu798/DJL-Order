// What has to be true before anybody chooses food in a group order. The same checks as for any cart (S1, S2, S5, 09 §3):
// a group is a way to fill a cart, never a way around a closed place, a stop, a licence or a pause.
import { AppError } from "@maple/contracts";
import { groupMemberName, sameName } from "@maple/domain";
import type { PoolClient } from "pg";
import { capabilityEnabled } from "../access/index.ts";
import type { CartRecord, StoreFacts } from "../cart/index.ts";
import { assertOrderable } from "../quote/index.ts";

export const groupsOn = (tx: PoolClient, store: Pick<StoreFacts, "id" | "province" | "city">): Promise<boolean> =>
  capabilityEnabled(tx, "cart.group", { storeId: store.id, province: store.province, city: store.city });

/** People may choose before the restaurant opens; everything else that stops an order stops them now, not at the price. */
export async function assertMayChoose(tx: PoolClient, store: StoreFacts, cart: Pick<CartRecord, "draft" | "channel">, now: Date): Promise<void> {
  if (!(await groupsOn(tx, store))) throw new AppError("ORDERING_PAUSED", "Group orders are paused right now");
  try {
    await assertOrderable(tx, store, cart.draft.fulfillment ?? (store.acceptsPickup ? "PICKUP" : "DELIVERY"), cart.channel, now);
  } catch (error) {
    if (!(error instanceof AppError && error.code === "STORE_CLOSED")) throw error;
  }
}

/** EC-250: a name is refused, not repaired, when it is anything else. */
export function nameOrRefuse(raw: string): string {
  const name = groupMemberName(raw);
  if (name === null) throw new AppError("UNSAFE_TEXT", "Use a first name, without links, numbers to call or messages", { field: "name" });
  return name;
}

export function assertNameFree(name: string, taken: readonly string[]): void {
  if (taken.some((n) => sameName(n, name))) throw new AppError("VALIDATION_FAILED", "Somebody in this group already uses that name", { field: "name", reason: "NAME_TAKEN" });
}

export const groupNotFound = (): AppError => new AppError("NOT_FOUND", "Group order not found");
