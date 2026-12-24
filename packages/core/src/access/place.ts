// Which places are open for ordering (09 §3.4, EC-242). A province sells only when a person opened it at /admin/areas;
// a city can be closed alone, or, where the province says so, only the cities opened by name sell. The rule is one SQL
// function, so search, menus, carts, quotes and store approval can never disagree. Never cached: a close works at once.
import { AppError } from "@maple/contracts";
import type { ClientBase } from "pg";

export async function placeOpen(tx: Pick<ClientBase, "query">, province: string, city: string): Promise<boolean> {
  const { rows } = await tx.query<{ open: boolean }>("SELECT place_open($1, $2) AS open", [province, city]);
  return rows[0]?.open === true;
}

/** New carts, quotes and payments stop in a closed place. Test stores are not in a place anyone can visit. */
export async function assertPlaceOpen(
  tx: Pick<ClientBase, "query">, store: { readonly province: string; readonly cityKey: string; readonly reviewOnly: boolean },
): Promise<void> {
  if (!store.reviewOnly && !(await placeOpen(tx, store.province, store.cityKey))) {
    throw new AppError("ORDERING_PAUSED", "Online ordering is paused right now", { reason: "AREA_CLOSED" });
  }
}
