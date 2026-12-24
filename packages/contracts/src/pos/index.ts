// The restaurant's till link in Settings (specs/02 §10, §12). Location and tax names are the owner's own words from the
// till: shown as text, never read as instructions. No key or token is ever part of these.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

const Count = z.number().int().min(0);
/** Same values as the menu's own tax categories, without the ones we don't sell. */
export const PosTaxCategory = z.enum(["PREPARED_FOOD", "BEVERAGE", "ZERO_RATED_GROCERY", "EXEMPT"]);
export type PosTaxCategory = z.infer<typeof PosTaxCategory>;

export const TillProvider = z.enum(["SQUARE", "DELIVERECT"]);
export type TillProvider = z.infer<typeof TillProvider>;

export const PosLinkView = z.strictObject({
  /** Tills this restaurant can connect now. Empty: DJL Order has no access to one here yet; the tablet is the only way. */
  can_connect: z.array(TillProvider).max(2),
  /** A Deliverect code was made and nobody used it yet; it works until then. */
  code_until: IsoInstant.nullable(),
  link: z.strictObject({
    provider: TillProvider,
    /** WAITING: Deliverect registered us, but the channel isn't switched on there yet. ENDING: back to the tablet, waiting for open orders. ENDED: the till's side stopped it; the store is paused until the owner acts. */
    status: z.enum(["CHOOSE_LOCATION", "WAITING", "ACTIVE", "NOT_ANSWERING", "ENDING", "ENDED"]),
    /** NOT_SENT: Deliverect sends the menu, and none came yet. NONE: read, but nothing can be sold yet (taxes not answered). REVIEW: a menu waits for the owner. */
    menu: z.enum(["NOT_SENT", "READING", "NONE", "REVIEW", "LIVE"]),
    synced_at: IsoInstant.nullable(), sync_failed: z.boolean(),
    /** Dishes left out because their tax or price is missing. */
    no_tax: Count, no_price: Count,
    /** Left out because we don't sell them or can't offer their choices as the till means them. */
    left_out: Count,
    /** Square refused to renew the permission: connect again before this. */
    reconnect_by: IsoInstant.nullable(),
  }).nullable(),
});
export type PosLinkView = z.infer<typeof PosLinkView>;

/** Exactly what Square puts on the way back; both are opaque to us. */
export const FinishPosLinkBody = z.strictObject({ code: z.string().min(1).max(191), state: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export type FinishPosLinkBody = z.infer<typeof FinishPosLinkBody>;
export const PosLinkStart = z.strictObject({ authorize_url: z.url() });
export type PosLinkStart = z.infer<typeof PosLinkStart>;
/** Shown once. The owner enters it at Deliverect as "External location ID"; only it can tie a Deliverect account to the restaurant. */
export const DeliverectCode = z.strictObject({ code: z.string().regex(/^DJL(-[0-9A-Z]{4}){4}$/), expires_at: IsoInstant });
export type DeliverectCode = z.infer<typeof DeliverectCode>;
/** The restaurant canceled an order's ticket at its till by hand. */
export const TillCancelDone = z.strictObject({ order_id: z.uuid() });
export const PosLinkFinished = z.strictObject({ store_id: z.uuid() });
export type PosLinkFinished = z.infer<typeof PosLinkFinished>;

export const PosLocations = z.strictObject({
  locations: z.array(z.strictObject({ id: z.string().max(60), name: z.string().max(120), city: z.string().max(80).nullable(), state: z.enum(["FREE", "TAKEN", "UNUSABLE"]) })).max(100),
});
export type PosLocations = z.infer<typeof PosLocations>;
export const ChoosePosLocationBody = z.strictObject({ location_id: z.string().regex(/^[A-Za-z0-9_-]{1,60}$/) });

export const PosTaxesView = z.strictObject({
  taxes: z.array(z.strictObject({ tax_id: z.string().max(60), name: z.string().max(80), percentage: z.string().max(12).nullable(), category: PosTaxCategory.nullable() })).max(50),
  /** Dishes without a tax at the till. */
  untaxed: PosTaxCategory.nullable(),
});
export type PosTaxesView = z.infer<typeof PosTaxesView>;
export const PosTaxChoices = z.strictObject({
  taxes: z.array(z.strictObject({ tax_id: z.string().min(1).max(60).regex(/^[A-Za-z0-9_]+$/), category: PosTaxCategory })).max(50),
  untaxed: PosTaxCategory.nullable(),
});
export type PosTaxChoices = z.infer<typeof PosTaxChoices>;
