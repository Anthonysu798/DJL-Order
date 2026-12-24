// What Deliverect sends (Channel API v3), cut down to what we use. Unknown fields are dropped, everything kept is bounded.
// One bad price or name must not lose the whole menu: such a dish is left out later, so those fields fall back to empty.
// Docs: https://developers.deliverect.com/v3.0-ordering-experience/reference/channel_register · channel_menu_update ·
//       channel_order_status · channel_snooze · channel_busy_mode (same folder)
import { z } from "zod";
import { cut, LinkId } from "./deliverectText.ts";

const Id = z.string().min(1).max(64);
const Ids = z.array(Id).max(500).catch([]);
const Count = z.number().int().min(0).max(1_000_000).catch(0);
const Cents = z.number().int().min(-1_000_000).max(10_000_000).nullable().catch(null);
const Plu = cut(200).catch("");

export const RegisterBody = z.object({
  status: z.enum(["register", "active", "inactive"]), channelLocationId: z.string().max(200).catch(""), channelLinkId: LinkId, locationId: LinkId,
});

const Hours = z.array(z.object({ dayOfWeek: z.number().int().min(1).max(7), startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), endTime: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/) })).max(70).catch([]);
const Entry = z.object({
  name: cut(300).catch(""), description: cut(1_000).catch(""), plu: Plu, referenceId: Plu, price: Cents, subProducts: Ids,
  takeawayTax: Count, deliveryTax: Count, min: Count, max: Count, multiMax: Count, maxFree: Count, minUniqueOptions: Count, maxUniqueOptions: Count, defaultQuantity: Count,
  productTags: z.array(z.number().int()).max(100).catch([]), visible: z.boolean().catch(true),
});
export type DvEntry = z.infer<typeof Entry>;
const MAX_ENTRIES = 5_000;
const Entries = z.record(z.string().max(64), Entry).refine((r) => Object.keys(r).length <= MAX_ENTRIES);
const Snoozed = z.record(z.string().max(64), z.object({ plu: Plu, snoozeEnd: z.string().max(40).catch("") })).refine((r) => Object.keys(r).length <= MAX_ENTRIES);

export const DvMenu = z.object({
  channelLinkId: LinkId, menuType: z.number().int().catch(0), currency: z.number().int().nullable().catch(null), availabilities: Hours,
  categories: z.array(z.object({ name: cut(200).catch(""), subProducts: Ids, availabilities: Hours })).max(500),
  products: Entries, modifiers: Entries, modifierGroups: Entries, snoozedProducts: Snoozed.catch({}),
});
export type DvMenu = z.infer<typeof DvMenu>;
/** The default, "synchronous" way: the body is the list of menus. The other way has to be switched on for us at Deliverect. */
export const MenuBody = z.array(DvMenu).min(1).max(20).refine((m) => m.every((x) => x.channelLinkId === m[0]?.channelLinkId));

export const StatusBody = z.object({
  orderId: z.string().max(100), status: z.number().int().min(0).max(1_000), timeStamp: z.string().max(40).optional(), channelOrderId: z.string().min(1).max(200), channelLink: LinkId,
});

const SnoozeItem = z.object({ plu: cut(200), snoozeEnd: z.string().max(40) });
const SnoozeItems = z.array(SnoozeItem).max(MAX_ENTRIES);
/** Their schema puts `allSnoozedItems` beside `data`, their samples inside it: both are read. */
export const SnoozeBody = z.object({
  channelLinkId: LinkId,
  operations: z.array(z.object({ action: z.enum(["snooze", "unsnooze"]), data: z.object({ items: SnoozeItems, allSnoozedItems: SnoozeItems.optional() }), allSnoozedItems: SnoozeItems.optional() })).min(1).max(100),
});

export const BusyBody = z.object({ channelLinkId: LinkId, status: z.enum(["PAUSED", "BUSY", "ONLINE"]), delay: z.number().int().min(0).max(1_440).optional() });
