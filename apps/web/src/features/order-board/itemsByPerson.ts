// Dishes of a group order together per person, so one bag can be packed after the other (03 CART-015). Dishes nobody put
// a name on belong to whoever ordered. An order without names stays one plain list.
import type { BoardOrder } from "@maple/contracts";

type Item = BoardOrder["items"][number];
export interface PersonItems { readonly name: string | null; readonly items: readonly Item[] }

export function itemsByPerson(order: Pick<BoardOrder, "items" | "customer_label">): readonly PersonItems[] {
  if (order.items.every((i) => i.for_person === null)) return [{ name: null, items: order.items }];
  const bags = new Map<string, { name: string; items: Item[] }>();
  for (const item of order.items) {
    const name = item.for_person ?? order.customer_label;
    const bag = bags.get(name.toLowerCase()) ?? { name, items: [] };
    bag.items.push(item);
    bags.set(name.toLowerCase(), bag);
  }
  return [...bags.values()];
}
