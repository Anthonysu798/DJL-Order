// Opens a restaurant's own courier account (M11 §4.6). The container brings the factories and the key; the secret lives
// only inside the adapter that is returned. BOOK needs an account in use. TRACK also works for one that was disconnected or
// stopped while its deliveries are on the road (EC-260).
import type { CourierAdapterFactory, CourierProvider, DeliveryAdapter, DoorDashDriveAccountRef, UberDirectAccountRef } from "@maple/adapters";
import type { Clock } from "@maple/domain";
import type { Pool, PoolClient } from "pg";
import type { FulfillmentDeps } from "../cart/index.ts";
import { openCredentials } from "../credentials/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { noteCourierRefusal } from "./courierRefused.ts";

export interface CourierAccess {
  /** From CREDENTIALS_KEY_HEX. null: no account can be connected or used. */
  readonly key: Uint8Array | null;
  readonly uberDirect: CourierAdapterFactory<UberDirectAccountRef>;
  readonly doorDashDrive: CourierAdapterFactory<DoorDashDriveAccountRef>;
  /** The practice courier; null outside local development. */
  readonly mock: DeliveryAdapter | null;
}

/** What is sealed for an account. `webhookSecret` proves the company's own calls to us (05 §4.6). */
export type CourierSecret = Readonly<Record<string, string>>;
export interface AccountFacts { readonly provider: CourierProvider; readonly externalCustomerId: string; readonly externalStoreId: string | null; readonly livemode: boolean }

export function adapterFor(access: Omit<CourierAccess, "key">, a: AccountFacts, secret: CourierSecret): DeliveryAdapter | null {
  const base = { externalCustomerId: a.externalCustomerId, externalStoreId: a.externalStoreId, livemode: a.livemode };
  if (a.provider === "MOCK") return access.mock;
  if (a.provider === "UBER_DIRECT") {
    return access.uberDirect({ ...base, provider: "UBER_DIRECT", credentials: { clientId: secret["clientId"] ?? "", clientSecret: secret["clientSecret"] ?? "" } });
  }
  return access.doorDashDrive({
    ...base, provider: "DOORDASH_DRIVE", credentials: { developerId: secret["developerId"] ?? "", keyId: secret["keyId"] ?? "", signingSecret: secret["signingSecret"] ?? "" },
  });
}

interface Row { provider: CourierProvider; external_customer_id: string; external_store_id: string | null; livemode: boolean; status: string; credentials_id: string | null }
export interface OpenCourierInput { readonly accountId: string; readonly storeId: string; readonly use: "BOOK" | "TRACK" }

/** null = not this store's, not in use, keys erased, or they can't be opened. `tx` runs as app_system. */
export async function openCourier(tx: PoolClient, access: CourierAccess | null, i: OpenCourierInput): Promise<DeliveryAdapter | null> {
  if (!access) return null;
  // BOOK holds the row: a disconnect either came first (no booking) or sees this delivery and keeps the keys for it.
  const { rows } = await tx.query<Row>(
    `SELECT provider, external_customer_id, external_store_id, livemode, status, credentials_id FROM courier_accounts WHERE id = $1 AND store_id = $2 ${i.use === "BOOK" ? "FOR SHARE" : ""}`,
    [i.accountId, i.storeId]);
  const a = rows[0];
  if (!a || (i.use === "BOOK" && a.status !== "ACTIVE")) return null;
  if (a.provider === "MOCK") return access.mock;
  if (!access.key || !a.credentials_id) return null;
  try {
    const secret = await openCredentials(tx, access.key, a.credentials_id, { storeId: i.storeId, provider: a.provider });
    return secret && adapterFor(access, { provider: a.provider, externalCustomerId: a.external_customer_id, externalStoreId: a.external_store_id, livemode: a.livemode }, secret);
  } catch {
    return null; // another key sealed it, or it was altered: same as having none
  }
}

/** The restaurant's own account as the price check uses it (cart/deps.ts). `pool` is the app_system pool: only a server that
 *  holds both it and the key can ask, so the chat server never does. */
export function ownCourierFor(deps: { readonly pool: Pool; readonly clock: Clock }, access: CourierAccess): NonNullable<FulfillmentDeps["ownCourier"]> {
  return {
    open: (storeId, accountId) => inSystemTx(deps.pool, (tx) => openCourier(tx, access, { accountId, storeId, use: "BOOK" })),
    refused: (r) => noteCourierRefusal(deps, r),
  };
}
