// Order → the till's own ids (02 §10.3). Null = something on it isn't at the till: the kitchen works from the tablet.
import type { PosAdapter, PosOrderDTO, PosOrderLine } from "@maple/adapters";
import { toJsonCents } from "@maple/domain";
import type { Pool } from "pg";
import type { TicketOrder } from "./submitToPos.ts";

interface ItemRow { stable_key: string; name: string; unit_price_cents: string; quantity: number; options: { stable_key: string; name: string; quantity: number; price_delta_cents: number }[] }

function lineOf(i: ItemRow, ext: ReadonlyMap<string, string>, adapter: PosAdapter): PosOrderLine | null {
  // A size is what the till sells: its id stands for the dish, and it is no modifier.
  const size = i.options.find((op) => adapter.isVariationOption(op.stable_key));
  const variation = size ? ext.get(`MODIFIER_OPTION:${size.stable_key}`) : ext.get(`ITEM:${i.stable_key}`);
  const modifiers = i.options.filter((op) => op !== size).map((op) => ({ externalModifierId: ext.get(`MODIFIER_OPTION:${op.stable_key}`), quantity: op.quantity, name: op.name, priceCents: op.price_delta_cents }));
  if (!variation || modifiers.some((m) => !m.externalModifierId)) return null;
  return {
    externalVariationId: variation, quantity: i.quantity, name: i.name,
    priceCents: toJsonCents(BigInt(i.unit_price_cents) - modifiers.reduce((n, m) => n + BigInt(m.priceCents) * BigInt(m.quantity), 0n)), // the order keeps one price for the dish with its choices
    modifiers: modifiers.map((m) => ({ ...m, externalModifierId: m.externalModifierId as string })),
  };
}

export async function buildTicket(pool: Pool, orderId: string, o: TicketOrder, adapter: PosAdapter): Promise<PosOrderDTO | null> {
  const items = await pool.query<ItemRow>(
    `SELECT i.stable_key, i.name, i.unit_price_cents, i.quantity - COALESCE(r.quantity, 0) AS quantity, i.options
     FROM order_items i LEFT JOIN order_item_removals r ON r.order_item_id = i.id WHERE i.order_id = $1 ORDER BY i.id`, [orderId]);
  const maps = await pool.query<{ entity: string; stable_key: string; external_id: string }>(
    "SELECT entity, stable_key, external_id FROM external_mappings WHERE pos_connection_id = $1 AND entity IN ('ITEM','MODIFIER_OPTION')", [o.conn_id]);
  const ext = new Map(maps.rows.map((m) => [`${m.entity}:${m.stable_key}`, m.external_id]));
  const lines = items.rows.filter((x) => x.quantity > 0).map((i) => lineOf(i, ext, adapter));
  if (lines.some((l) => l === null)) return null;
  return {
    shortCode: o.short_code, lines: lines.filter((l) => l !== null), foodSubtotalCents: Number(o.subtotal_cents), foodTaxCents: Number(o.food_tax_cents),
    placedAt: o.placed_at, cutlery: o.cutlery, hasNotes: o.has_notes,
    fulfillment: { type: o.fulfillment_type, recipientFirstName: o.pickup_name.split(" ")[0] ?? "", readyAt: o.promised_ready_at?.toISOString() ?? null, prepTimeMinutes: o.prep_time_minutes },
  };
}
