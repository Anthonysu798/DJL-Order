// Which courier account carries for a store (M11 §4.6): the restaurant's own first, Uber Direct before DoorDash Drive, and
// DJL Order's only when there is none. A company counts only while its switch is on for the store (EC-128). Runs inside a
// customer's transaction, so it learns that an account exists and nothing more (`store_couriers`, 0061).
import type { CourierProvider } from "@maple/adapters";
import type { CourierBilledTo } from "@maple/domain";
import type { PoolClient } from "pg";
import { capabilityEnabled, type CapabilityScope } from "../access/index.ts";

export interface CourierChoice {
  readonly provider: CourierProvider;
  readonly billedTo: CourierBilledTo;
  /** The restaurant's account; null when DJL Order pays. */
  readonly accountId: string | null;
}

export const PROVIDER_CAPABILITY: Readonly<Record<CourierProvider, string>> = {
  MOCK: "delivery.mock", UBER_DIRECT: "delivery.uber_direct", DOORDASH_DRIVE: "delivery.doordash_drive",
};

export async function chooseCourier(tx: PoolClient, storeId: string, scope: Omit<CapabilityScope, "storeId">, platform: CourierProvider | null): Promise<CourierChoice | null> {
  const on = (provider: CourierProvider) => capabilityEnabled(tx, PROVIDER_CAPABILITY[provider], { ...scope, storeId });
  const { rows } = await tx.query<{ account_id: string; provider: CourierProvider }>("SELECT account_id, provider FROM store_couriers($1)", [storeId]);
  for (const r of rows) if (await on(r.provider)) return { provider: r.provider, billedTo: "RESTAURANT", accountId: r.account_id };
  return platform && await on(platform) ? { provider: platform, billedTo: "PLATFORM", accountId: null } : null;
}

/** The same company on the same account: a price from one is never booked or paid on another. */
export const sameCourier = (a: { readonly provider: string; readonly courierAccountId: string | null }, b: CourierChoice): boolean =>
  a.provider === b.provider && a.courierAccountId === b.accountId;
