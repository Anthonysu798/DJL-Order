// Worker-side dependencies for courier dispatch (app_system pool, specs/05 §4).
import type { DeliveryAdapter } from "@maple/adapters";
import type { Clock } from "@maple/domain";
import type { Logger } from "@maple/observability";
import type { Pool, PoolClient } from "pg";

export interface DeliveryDeps {
  readonly pool: Pool;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly piiKey: Uint8Array;
  /** null until a courier provider (or the local mock) is configured: dispatch then fails visibly. */
  readonly delivery: DeliveryAdapter | null;
}

export interface DeliveryRow {
  readonly id: string;
  readonly order_id: string;
  readonly store_id: string;
  readonly attempt: number;
  readonly status: string;
  readonly external_delivery_id: string;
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

const SELECT_ROW = "SELECT d.id, d.order_id, o.store_id, d.attempt, d.status, d.external_delivery_id FROM deliveries d JOIN orders o ON o.id = d.order_id";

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
