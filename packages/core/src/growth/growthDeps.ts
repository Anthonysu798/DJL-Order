// Everything about earning a credit runs on the system pool: customers have no rights on these tables, and every function
// here names the person it acts for (M11 §4.4, §4.5).
import type { Clock } from "@maple/domain";
import type { Pool, PoolClient } from "pg";
import type { Logger } from "@maple/observability";
import { capabilityEnabled } from "../access/index.ts";

export interface GrowthDeps {
  /** app_system. */
  readonly pool: Pool;
  readonly clock: Clock;
  /** Test orders earn only where every order is a test order: never in production. */
  readonly testOrders: boolean;
}
export interface GrowthJobDeps extends GrowthDeps { readonly logger: Logger }

/** Off: nobody joins, nothing is stamped and nothing is paid. What is waiting stays, and goes on when it is on again. */
export const earningOn = (tx: PoolClient): Promise<boolean> => capabilityEnabled(tx, "growth.earn");

export interface Terms {
  readonly id: string;
  readonly monthly_budget_cents: number; readonly referral_each_cents: number; readonly referral_min_food_cents: number; readonly hold_days: number;
  readonly per_month_max: number; readonly lifetime_max: number; readonly review_every_referral: boolean;
  readonly reward_cents: number; readonly reward_orders: number; readonly reward_min_food_cents: number;
  /** A phone number whose kind can't be found out: shown to staff, or refused. */
  readonly unknown_phone: "FLAG" | "REFUSE";
}
const COLUMNS = `id, monthly_budget_cents, referral_each_cents, referral_min_food_cents, hold_days, per_month_max, lifetime_max, review_every_referral,
  reward_cents, reward_orders, reward_min_food_cents, unknown_phone`;

/** The offer in force now. */
export async function currentTerms(tx: PoolClient, now: Date): Promise<Terms> {
  const { rows } = await tx.query<Terms>(`SELECT ${COLUMNS} FROM growth_terms WHERE effective_from <= $1 ORDER BY effective_from DESC LIMIT 1`, [now]);
  if (!rows[0]) throw new Error("no growth terms in force");
  return rows[0];
}

/** The offer somebody started under: a later one never changes it. */
export async function termsById(tx: PoolClient, id: string): Promise<Terms> {
  const { rows } = await tx.query<Terms>(`SELECT ${COLUMNS} FROM growth_terms WHERE id = $1`, [id]);
  if (!rows[0]) throw new Error("unknown growth terms");
  return rows[0];
}

/** SQL: money went back, is on its way back, or the bank is asking about it. `o` is the order. */
export const MONEY_WENT_BACK = `(EXISTS (SELECT 1 FROM refunds f WHERE f.order_id = o.id AND f.status IN ('APPROVED','SUBMITTED','UNKNOWN','SUCCEEDED'))
  OR EXISTS (SELECT 1 FROM disputes d WHERE d.order_id = o.id AND d.status NOT IN ('won','warning_closed')))`;

/** SQL: how the food was handed over (domain HandoverProof). `o` is the order. A driver's own word is not proof. */
export const HANDOVER = `CASE WHEN o.fulfillment_type = 'PICKUP' THEN
    CASE WHEN EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type = 'order.picked_up') THEN 'CODE'
         WHEN EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type = 'order.handover_override') THEN 'WITHOUT_CODE' ELSE 'BY_ITSELF' END
  ELSE COALESCE((SELECT CASE WHEN d.provider <> 'MERCHANT' THEN 'DELIVERED' WHEN (d.proof->>'verified')::boolean THEN 'CODE' ELSE 'WITHOUT_CODE' END
    FROM deliveries d WHERE d.order_id = o.id AND d.status = 'DELIVERED' ORDER BY d.attempt DESC LIMIT 1), 'BY_ITSELF') END`;

/** SQL: this person works for the restaurant of the order. */
export const worksThere = (user: string): string =>
  `EXISTS (SELECT 1 FROM merchant_members mm WHERE mm.merchant_id = o.merchant_id AND mm.user_id = ${user} AND mm.revoked_at IS NULL)`;
