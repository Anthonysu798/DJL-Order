// The restaurant's own courier account (M11 plan §4.6): connecting it in Settings, and "book anyway" on the board. Keys go
// in and never come back out; answers carry a state and the last characters of the customer id.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

export const CourierCompany = z.enum(["UBER_DIRECT", "DOORDASH_DRIVE", "MOCK"]); // MOCK: the practice courier of local development
export type CourierCompany = z.infer<typeof CourierCompany>;

const key = (max: number) => z.string().trim().min(3).max(max).regex(/^[\x21-\x7e]+$/, "no spaces");
/** Exactly what each company's own page shows. Developer.uber.com and developer.doordash.com. */
export const ConnectCourierBody = z.discriminatedUnion("provider", [
  z.strictObject({ provider: z.literal("UBER_DIRECT"), customer_id: key(100).regex(/^[A-Za-z0-9_-]+$/), client_id: key(200), client_secret: key(400) }),
  z.strictObject({ provider: z.literal("DOORDASH_DRIVE"), developer_id: key(100), key_id: key(100), signing_secret: key(400) }),
  z.strictObject({ provider: z.literal("MOCK") }),
]);
export type ConnectCourierBody = z.infer<typeof ConnectCourierBody>;

export const CourierAccount = z.strictObject({
  id: Uuid, provider: CourierCompany,
  /** ACTIVE = offered to customers. SUSPENDED = the company refused the keys or the account; the owner has to act. */
  state: z.enum(["ACTIVE", "SUSPENDED"]),
  /** Last four characters of the account number, never more. */
  ends_with: z.string().max(4), livemode: z.boolean(), connected_at: IsoInstant, checked_at: IsoInstant.nullable(),
  /** Live updates: the company calls us at this address. Without them the same steps arrive about every minute. */
  updates: z.strictObject({ url: z.string().url(), on: z.boolean() }),
  /** Deliveries on the road through this account. */
  on_the_road: z.number().int().nonnegative(),
});
export type CourierAccount = z.infer<typeof CourierAccount>;

export const StoreCouriers = z.strictObject({
  accounts: z.array(CourierAccount).max(5),
  /** What this restaurant can connect now: switched on in its area, and set up on our side. */
  can_connect: z.array(CourierCompany).max(3),
  /** Disconnected, but deliveries on the road still need the keys. They are erased when those end. */
  finishing: z.number().int().nonnegative(),
});
export type StoreCouriers = z.infer<typeof StoreCouriers>;

/** Uber Direct makes the signing key: the owner pastes it. DoorDash asks for a password: we make it and show it once. */
export const CourierUpdatesBody = z.strictObject({ signing_key: key(400).optional() });
export const CourierUpdatesSet = z.strictObject({ couriers: StoreCouriers, password: z.string().max(200).nullable() });
export type CourierUpdatesSet = z.infer<typeof CourierUpdatesSet>;

/** The price rise the manager saw on the board (above $1.00) and agrees to pay the courier company. */
export const BookCourierBody = z.strictObject({ expected_version: z.number().int().nonnegative(), price_rise_cents: z.number().int().min(1).max(100_000) });
export type BookCourierBody = z.infer<typeof BookCourierBody>;
