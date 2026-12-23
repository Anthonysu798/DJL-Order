// "Accept with changes" (specs/08 §4.3, MRC-006/007): staff pick how many of each line to remove; the server prices
// the result (changes-preview). The board never computes a total itself; it only shows the server's cents.
import type { BoardOrder, ChangesPreview } from "@maple/contracts";

/** order_item_id → quantity removed. */
export type Removals = Readonly<Record<string, number>>;

export interface Removal { readonly order_item_id: string; readonly quantity: number }

export function stepRemoval(removals: Removals, item: Pick<BoardOrder["items"][number], "order_item_id" | "quantity">, delta: 1 | -1): Removals {
  const now = removals[item.order_item_id] ?? 0;
  const next = Math.min(item.quantity, Math.max(0, now + delta));
  if (next === now) return removals;
  const rest = Object.fromEntries(Object.entries(removals).filter(([id]) => id !== item.order_item_id));
  return next === 0 ? rest : { ...rest, [item.order_item_id]: next };
}

/** Wire list for changes-preview / accept-with-changes, in the order's item order. */
export function removalList(order: Pick<BoardOrder, "items">, removals: Removals): Removal[] {
  return order.items
    .filter((it) => (removals[it.order_item_id] ?? 0) > 0)
    .map((it) => ({ order_item_id: it.order_item_id, quantity: removals[it.order_item_id] ?? 0 }));
}

export type PreviewState =
  | { readonly kind: "none" }
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly preview: ChangesPreview }
  | { readonly kind: "error" };

/** What the sheet's footer may do with the current preview. Confirming waits for a fresh, allowed preview. */
export function changesVerdict(preview: PreviewState): "pick" | "wait" | "ok" | "tooLarge" | "error" {
  switch (preview.kind) {
    case "none": return "pick";
    case "loading": return "wait";
    case "error": return "error";
    case "ready": return preview.preview.allowed ? "ok" : "tooLarge";
  }
}
