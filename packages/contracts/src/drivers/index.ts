// Restaurants' own drivers (05 §5, 08 §4.5): the managers' list, assignment on the board, and the driver's page. The
// page is opened by a one-delivery link; the full address and phone are only in `dropoff`, null until pickup (DLV-016).
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { LOCALE_CODES } from "../locale/index.ts";

const Version = z.number().int().min(0);
const CanadianMobile = z.string().regex(/^\+1[2-9]\d{9}$/);

export const DriverStatus = z.enum(["INVITED", "ACTIVE", "DEACTIVATED"]);
export const StoreDriver = z.strictObject({
  driver_id: Uuid, name: z.string().max(40), phone_last4: z.string().regex(/^\d{4}$/), status: DriverStatus, on_delivery: z.boolean(),
});
export type StoreDriver = z.infer<typeof StoreDriver>;
export const DriversResponse = z.strictObject({ drivers: z.array(StoreDriver).max(50) });
export type DriversResponse = z.infer<typeof DriversResponse>;
export const AddDriverBody = z.strictObject({ name: z.string().trim().min(1).max(40), phone_e164: CanadianMobile, locale: z.enum(LOCALE_CODES) });
export type AddDriverBody = z.infer<typeof AddDriverBody>;
export const DriverCodeSent = z.strictObject({ driver: StoreDriver, challenge_id: Uuid, expires_at: IsoInstant });
export type DriverCodeSent = z.infer<typeof DriverCodeSent>;
export const ConfirmDriverBody = z.strictObject({ challenge_id: Uuid, code: z.string().regex(/^\d{6}$/) });

export const AssignDriverBody = z.strictObject({ expected_version: Version, driver_id: Uuid });
/** Staff close a delivery their driver could not close (dead phone, came back with the food). */
export const DeliveryResultBody = z.strictObject({ expected_version: Version, result: z.enum(["DELIVERED", "NOT_DELIVERED"]) });

export const DriverProblem = z.enum(["CUSTOMER_NOT_ANSWERING", "WRONG_ADDRESS", "CANT_FIND_BUILDING", "SAFETY"]);
export type DriverProblem = z.infer<typeof DriverProblem>;
export const NoCodeReason = z.enum(["CUSTOMER_HAS_NO_CODE", "HANDED_TO_SOMEONE_ELSE", "LEFT_SAFE_PLACE"]);
export type NoCodeReason = z.infer<typeof NoCodeReason>;

export const DriverDropoff = z.strictObject({
  line1: z.string().max(120), line2: z.string().max(40).nullable(), city: z.string().max(60), province: z.string().length(2),
  postal_code: z.string().max(7), notes: z.string().max(280).nullable(), leave_at_door: z.boolean(), phone_e164: z.string().max(16).nullable(),
});
export const DriverDelivery = z.strictObject({
  status: z.enum(["ASSIGNED", "PICKED_UP", "DELIVERED", "NOT_DELIVERED", "CANCELED"]),
  short_code: z.string().max(12), store_name: z.string().max(120), store_address: z.string().max(200), store_phone_e164: z.string().max(16),
  store_timezone: z.string().max(64), customer_label: z.string().max(60), item_count: z.number().int(),
  /** City and the first half of the postal code: enough to plan, not enough to find the door. */
  area: z.string().max(80),
  order_ready: z.boolean(), ready_at: IsoInstant.nullable(), dropoff_by: IsoInstant.nullable(),
  dropoff: DriverDropoff.nullable(), code_attempts_left: z.number().int().min(0).max(5), problems: z.array(DriverProblem).max(4),
  test_order: z.boolean(),
});
export type DriverDelivery = z.infer<typeof DriverDelivery>;
export const DriverDeliverBody = z.discriminatedUnion("how", [
  z.strictObject({ how: z.literal("CODE"), code: z.string().trim().regex(/^\d{4}$/) }),
  z.strictObject({ how: z.literal("LEFT_AT_DOOR") }),
  z.strictObject({ how: z.literal("NO_CODE"), reason: NoCodeReason }),
]);
export type DriverDeliverBody = z.infer<typeof DriverDeliverBody>;
export const DriverDeliverResult = z.strictObject({ result: z.enum(["DELIVERED", "WRONG_CODE", "LOCKED"]), delivery: DriverDelivery });
export type DriverDeliverResult = z.infer<typeof DriverDeliverResult>;
export const DriverProblemBody = z.strictObject({ kind: DriverProblem });
