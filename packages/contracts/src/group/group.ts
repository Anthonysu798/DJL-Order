// Group orders (03 CART-015, EC-246…250). One person starts and pays; friends open a link and change only their own dishes.
// What a friend reads never holds an address, a phone, an email, the checkout, its total or the order's id.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { CartLineView, CartOptionInput, FulfillmentWire } from "../cart/index.ts";
import { StableKey } from "../catalog/index.ts";

/** Time to choose, in minutes. The table allows 6 hours in all; the last half hour is kept for paying. */
export const GROUP_MINUTES = { min: 10, max: 330, usual: 60 } as const;
/** The organizer and 19 friends. */
export const GROUP_FRIENDS_MAX = 19;

const PersonName = z.string().trim().min(1).max(40);
/** Food before tax, per person. The organizer pays, so this is a limit on what is chosen, not a price. */
const LimitCents = z.number().int().min(100).max(50_000);
const Minutes = z.number().int().min(GROUP_MINUTES.min).max(GROUP_MINUTES.max);
/** 32 random bytes, base64url without padding: the link's key. */
export const GroupKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

// ── The organizer (who holds the cart) ──
export const StartGroupBody = z.strictObject({
  organizer_name: PersonName, limit_cents: LimitCents.nullable().default(null), closes_in_minutes: Minutes.default(GROUP_MINUTES.usual),
});
export type StartGroupBody = z.infer<typeof StartGroupBody>;

/** `closes_in_minutes` counts from now and opens a closed group again; `closed` ends the choosing at once. */
export const UpdateGroupBody = z.strictObject({
  organizer_name: PersonName.optional(), limit_cents: LimitCents.nullable().optional(), closes_in_minutes: Minutes.optional(), closed: z.literal(true).optional(),
}).refine((b) => Object.keys(b).length > 0 && !(b.closed && b.closes_in_minutes !== undefined), { message: "Send one change" });
export type UpdateGroupBody = z.infer<typeof UpdateGroupBody>;

/** Everybody not named here leaves with their dishes, also somebody who joined a second ago (EC-249). */
export const ResetGroupLinkBody = z.strictObject({ keep: z.array(Uuid).max(GROUP_FRIENDS_MAX) });
export type ResetGroupLinkBody = z.infer<typeof ResetGroupLinkBody>;

export const GroupPerson = z.strictObject({
  member_id: Uuid, name: z.string().max(40), done: z.boolean(), item_count: z.number().int().min(0),
  /** One of this person's dishes can't be ordered right now (EC-248). */
  sold_out: z.boolean(),
});

export const HostedGroup = z.strictObject({
  cart_id: Uuid,
  /** Changes with every edit by anybody: read the cart again when it moved. */
  cart_revision: z.number().int().min(0),
  organizer_name: z.string().max(40),
  limit_cents: LimitCents.nullable(),
  closes_at: IsoInstant,
  /** The restaurant's clock, for showing `closes_at`. */
  timezone: z.string().max(64),
  /** OPEN: friends can choose. CLOSED: nobody can any more, and the organizer can pay or open it again. */
  state: z.enum(["OPEN", "CLOSED"]),
  people: z.array(GroupPerson).max(GROUP_FRIENDS_MAX),
});
export type HostedGroup = z.infer<typeof HostedGroup>;

/** `join_url` only right after a link was made: we keep a hash of its key, so nobody can read it again later. */
export const HostedGroupWithLink = HostedGroup.extend({ join_url: z.url().max(300).nullable() });
export type HostedGroupWithLink = z.infer<typeof HostedGroupWithLink>;

/** `offered`: group orders are switched on for this restaurant. */
export const CartGroupState = z.strictObject({ offered: z.boolean(), group: HostedGroup.nullable() });
export type CartGroupState = z.infer<typeof CartGroupState>;

// ── Friends ──
export const LookAtGroupBody = z.strictObject({ key: GroupKey });
export const JoinGroupBody = z.strictObject({ key: GroupKey, name: PersonName });
export type JoinGroupBody = z.infer<typeof JoinGroupBody>;

const StoreShown = z.strictObject({ slug: z.string(), name: z.string(), timezone: z.string().max(64) });

/** What the link says before somebody joins. */
export const GroupInvitation = z.strictObject({
  organizer_name: z.string().max(40), store: StoreShown, closes_at: IsoInstant, limit_cents: LimitCents.nullable(),
});
export type GroupInvitation = z.infer<typeof GroupInvitation>;

/** An edit by a friend. There is no person's name, no price and no revision in it: the server knows whose lines these are. */
export const GroupLineOperation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), item_key: StableKey, quantity: z.number().int().min(1).max(99), options: z.array(CartOptionInput).max(30).default([]), special_instructions: z.string().max(140).optional() }),
  z.strictObject({ op: z.literal("set_quantity"), line_id: Uuid, quantity: z.number().int().min(0).max(99) }),
  z.strictObject({ op: z.literal("replace_options"), line_id: Uuid, options: z.array(CartOptionInput).max(30) }),
  z.strictObject({ op: z.literal("remove"), line_id: Uuid }),
]);
export type GroupLineOperation = z.infer<typeof GroupLineOperation>;
export const ChangeGroupLinesBody = z.strictObject({ operations: z.array(GroupLineOperation).min(1).max(20) });
export const GroupDoneBody = z.strictObject({ done: z.boolean() });

/** OPEN: choose. CLOSED: the choosing is over. PAYING: the organizer is at checkout. Then ORDERED or NOT_ORDERED. */
export const GroupStage = z.enum(["OPEN", "CLOSED", "PAYING", "ORDERED", "NOT_ORDERED"]);
export type GroupStage = z.infer<typeof GroupStage>;

/** Dishes of the others: what and how many. Their notes and allergies stay between them, the organizer and the kitchen. */
export const GroupTableEntry = z.strictObject({
  name: z.string().max(40), organizer: z.boolean(), you: z.boolean(), done: z.boolean(),
  items: z.array(z.strictObject({ name: z.string().max(120), quantity: z.number().int().min(1).max(99) })).max(50),
});

export const JoinedGroup = z.strictObject({
  organizer_name: z.string().max(40),
  store: StoreShown,
  stage: GroupStage,
  fulfillment: FulfillmentWire.nullable(),
  closes_at: IsoInstant,
  limit_cents: LimitCents.nullable(),
  /** Once ordered and accepted: when the restaurant says it will be ready. */
  ready_at: IsoInstant.nullable(),
  you: z.strictObject({ name: z.string().max(40), done: z.boolean(), subtotal_cents: z.number().int().min(0) }),
  /** Your own dishes, as the cart shows them. */
  lines: z.array(CartLineView).max(50),
  everyone: z.array(GroupTableEntry).max(GROUP_FRIENDS_MAX + 1),
});
export type JoinedGroup = z.infer<typeof JoinedGroup>;
