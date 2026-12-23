// Screens that receive a restaurant's orders (08 §4.4, §7a; MRC-013, MRC-017). A "store tablet" is signed in for the
// store with staff rights only; any other screen with the board open is listed so owners can see who is receiving.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

/** The board says it is open this often; a screen silent for longer than OFFLINE is not receiving orders. */
export const DEVICE_HEARTBEAT_MS = 15_000;
export const DEVICE_OFFLINE_MS = 30_000;

const Label = z.string().trim().min(1).max(40);
export const RegisterDeviceBody = z.strictObject({ label: Label });
export type RegisterDeviceBody = z.infer<typeof RegisterDeviceBody>;
export const DeviceRegistered = z.strictObject({ device_id: z.uuid() });
export type DeviceRegistered = z.infer<typeof DeviceRegistered>;
export const HeartbeatBody = z.strictObject({ on_shift: z.boolean() });
export type HeartbeatBody = z.infer<typeof HeartbeatBody>;

export const StoreDevice = z.strictObject({
  id: z.uuid(), label: z.string().max(40), store_tablet: z.boolean(), online: z.boolean(),
  last_seen_at: IsoInstant.nullable(), on_shift_since: IsoInstant.nullable(),
});
export const StoreDevices = z.strictObject({ devices: z.array(StoreDevice).max(20) });
export type StoreDevices = z.infer<typeof StoreDevices>;
