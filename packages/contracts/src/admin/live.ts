// Live numbers (specs/09 §11): what is happening right now. Counts only: no customer and no single order in here.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { CapabilityKey } from "./capabilities.ts";
import { ExceptionType } from "./exceptions.ts";

const n = z.number().int().min(0);
export const LiveStore = z.strictObject({
  id: Uuid, name: z.string().max(120), city: z.string().max(80), in_flight: n, waiting: n, late: n,
  /** Middle accept time and orders that ran out of time, last two hours. */
  accept_seconds: n.nullable(), missed: n, watching: z.boolean(),
});
export type LiveStore = z.infer<typeof LiveStore>;
export const LiveNumbers = z.strictObject({
  server_time: IsoInstant,
  stages: z.strictObject({ PLACED: n, ACCEPTED: n, PREPARING: n, READY: n, OUT_FOR_DELIVERY: n }),
  deliveries: z.strictObject({ open: n, no_courier: n, late: n }),
  exceptions: z.array(z.strictObject({ type: ExceptionType, open: n, overdue: n })).max(30),
  switches_off: z.array(z.strictObject({ key: CapabilityKey, scope: z.string().max(140) })).max(100),
  stores: z.array(LiveStore).max(100),
  /** Today so far, by where the order came from. */
  channels: z.array(z.strictObject({ channel: z.string().max(20), carts: n, checkouts: n, orders: n })).max(10),
});
export type LiveNumbers = z.infer<typeof LiveNumbers>;
