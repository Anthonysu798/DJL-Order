// Worker-side dependencies for courier dispatch (app_system pool, specs/05 §4).
import type { DeliveryAdapter, DeliveryLookupHint } from "@maple/adapters";
import type { Clock, CourierBilledTo } from "@maple/domain";
import type { Logger } from "@maple/observability";
import type { Pool, PoolClient } from "pg";
import { openCourier, type CourierAccess } from "../couriers/index.ts";
import { inSystemTx } from "../payments/index.ts";

export interface DeliveryDeps {
  readonly pool: Pool;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly piiKey: Uint8Array;
  /** The courier on DJL Order's own account: the practice one in local development. null: such an order fails visibly. */
  readonly delivery: DeliveryAdapter | null;
  /** Opens restaurants' own accounts (M11 §4.6). Absent: none can be used. */
  readonly access?: CourierAccess | null;
}

export interface DeliveryRow {
  readonly id: string;
  readonly order_id: string;
  readonly store_id: string;
  readonly attempt: number;
  readonly status: string;
  readonly external_delivery_id: string;
  readonly provider: string;
  readonly provider_delivery_id: string | null;
  /** When the booking was last sent, or its row written when it never was. */
  readonly requested_at: Date;
  readonly billed_to: CourierBilledTo;
  readonly courier_account_id: string | null;
}

/** Every `get` and `cancel` passes this. Without it "not there" is believed while a slow booking is still on its way. */
export const hintOf = (d: Pick<DeliveryRow, "provider_delivery_id" | "requested_at">): DeliveryLookupHint =>
  ({ providerDeliveryId: d.provider_delivery_id, requestedAt: d.requested_at });

/** The account this delivery was booked on, also after it was disconnected: its keys stay until the food arrived (EC-260). */
export async function courierOf(deps: DeliveryDeps, d: DeliveryRow): Promise<DeliveryAdapter | null> {
  const accountId = d.courier_account_id;
  if (accountId) return inSystemTx(deps.pool, (tx) => openCourier(tx, deps.access ?? null, { accountId, storeId: d.store_id, use: "TRACK" }));
  return deps.delivery?.provider === d.provider ? deps.delivery : null;
}

/** 05 §4.4: the effect key doubles as the provider's external id. */
export const externalIdFor = (orderId: string, attempt: number) => `mpl-${orderId}-${attempt}`;

/** Automatic re-dispatches after a courier cancel (§6.2); beyond this a human decides. */
export const MAX_ATTEMPTS = 3;

/** Structural read of the adapters' DeliveryAdapterError (core imports adapters as types only). */
export function deliveryErrorKind(error: unknown): "UNKNOWN_OUTCOME" | "REJECTED" | "TRANSIENT" | null {
  const e = error as { name?: unknown; kind?: unknown } | null;
  if (!e || e.name !== "DeliveryAdapterError") return null;
  return e.kind === "REJECTED" || e.kind === "TRANSIENT" || e.kind === "UNKNOWN_OUTCOME" ? e.kind : null;
}

/** The columns of a DeliveryRow, from `deliveries d JOIN orders o`. */
export const DELIVERY_COLUMNS = `d.id, d.order_id, o.store_id, d.attempt, d.status, d.external_delivery_id, d.provider, d.provider_delivery_id,
  COALESCE(d.requested_at, d.created_at) AS requested_at, d.billed_to, d.courier_account_id`;
const SELECT_ROW = `SELECT ${DELIVERY_COLUMNS} FROM deliveries d JOIN orders o ON o.id = d.order_id`;

/** Locks an attempt for applying provider state. Always the order row first, then the delivery row, the same order
 *  dispatch uses, so dispatch, settle and the poller cannot deadlock each other (review L5). */
export async function lockAttempt(tx: PoolClient, deliveryId: string): Promise<DeliveryRow | null> {
  await tx.query("SELECT 1 FROM orders WHERE id = (SELECT order_id FROM deliveries WHERE id = $1) FOR UPDATE", [deliveryId]);
  const { rows } = await tx.query<DeliveryRow>(`${SELECT_ROW} WHERE d.id = $1 FOR UPDATE OF d`, [deliveryId]);
  return rows[0] ?? null;
}

/** The attempt of one order, locked; the caller already holds the order row (dispatch's prepare). */
export async function lockAttemptOf(tx: PoolClient, orderId: string, attempt: number): Promise<DeliveryRow | null> {
  const { rows } = await tx.query<DeliveryRow>(`${SELECT_ROW} WHERE d.order_id = $1 AND d.attempt = $2 FOR UPDATE OF d`, [orderId, attempt]);
  return rows[0] ?? null;
}
