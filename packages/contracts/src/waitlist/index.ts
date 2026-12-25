// Waitlist (EC-003): tell someone once when DJL Order opens in their city, or when restaurants there can sign up.
import { z } from "zod";
import { StaffNote } from "../auth/index.ts";
import { ProvinceWire } from "../merchant/index.ts";
import { LocaleCode } from "../locale/index.ts";

export const WaitlistKind = z.enum(["CUSTOMER", "RESTAURANT"]);
export type WaitlistKind = z.infer<typeof WaitlistKind>;

/** Letters, spaces, hyphens, apostrophes, and a full stop only before a space ("St. John's"). The name is written into the
 *  email that goes to that address, so it must not be able to carry a link or a sentence. */
export const PlaceName = z.string().trim().min(2).max(40).regex(/^\p{L}(?:[\p{L}\p{M}'’ -]|\.(?= ))*$/u);
export const WaitlistJoin = z.strictObject({ kind: WaitlistKind, email: z.string().min(3).max(254), place: PlaceName, province: ProvinceWire, locale: LocaleCode });
export type WaitlistJoin = z.infer<typeof WaitlistJoin>;
export const WaitlistLeave = z.strictObject({ email: z.string().min(3).max(254) });
export type WaitlistLeave = z.infer<typeof WaitlistLeave>;
/** Whether a new restaurant can sign up now (09 §3). */
export const SignUpOpen = z.strictObject({
  open: z.boolean(),
  /** Only when a place was asked about: false means a restaurant there can be set up but not go live yet (09 §3.4). */
  place_open: z.boolean().optional(),
});
export type SignUpOpen = z.infer<typeof SignUpOpen>;
export const SignUpQuery = z.strictObject({ province: ProvinceWire.optional(), city: z.string().trim().min(2).max(60).optional() });

export const WaitlistPlace = z.strictObject({
  kind: WaitlistKind, province: ProvinceWire, place_key: z.string().max(60), place: z.string().max(60), waiting: z.number().int().min(1), since: z.iso.datetime({ offset: true }),
  /** CUSTOMER: restaurants live in that city. RESTAURANT: null. */
  live_stores: z.number().int().min(0).nullable(),
  /** Whether the email would be true today: a restaurant is live there, or sign-ups are on there. */
  can_invite: z.boolean(),
});
export type WaitlistPlace = z.infer<typeof WaitlistPlace>;
export const WaitlistPlaces = z.strictObject({ places: z.array(WaitlistPlace).max(200) });
export type WaitlistPlaces = z.infer<typeof WaitlistPlaces>;
export const WaitlistInvite = z.strictObject({ kind: WaitlistKind, province: ProvinceWire, place_key: z.string().min(2).max(60), reason: StaffNote });
export type WaitlistInvite = z.infer<typeof WaitlistInvite>;
