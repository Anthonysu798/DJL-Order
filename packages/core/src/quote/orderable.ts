// QUOTE-004 preconditions shared by createQuote and /pay (CHK-005): each failure has its own code and nothing is charged.
import { AppError } from "@maple/contracts";
import { asapCutoff, closingTimeAfter, type Fulfillment, type StoreSchedule } from "@maple/domain";
import type { PoolClient } from "pg";
import { loadStoreSchedule, type CartChannel, type StoreFacts } from "../cart/index.ts";
import { capabilityEnabled } from "../access/index.ts";

const CHANNEL_CAPABILITY: Partial<Record<CartChannel, string>> = {
  CHATGPT: "channel.chatgpt", CLAUDE: "channel.claude", OTHER_MCP: "channel.other_mcp",
};

export interface PaymentsAccountRow {
  readonly accountId: string;
  readonly provider: "stripe" | "mock";
  readonly cardPaymentsStatus: "active" | "pending" | "inactive" | "restricted";
  readonly livemode: boolean;
  readonly readinessCheckedAt: Date | null;
}

/** The connected account of the store's merchant, through a narrow definer function (customers cannot read stripe_accounts). */
export async function storePaymentsAccount(tx: PoolClient, storeId: string): Promise<PaymentsAccountRow | null> {
  const { rows } = await tx.query<{
    account_id: string; provider: "stripe" | "mock"; card_payments_status: PaymentsAccountRow["cardPaymentsStatus"];
    livemode: boolean; readiness_checked_at: Date | null;
  }>("SELECT * FROM store_payments_account($1)", [storeId]);
  const r = rows[0];
  return r ? {
    accountId: r.account_id, provider: r.provider, cardPaymentsStatus: r.card_payments_status, livemode: r.livemode,
    readinessCheckedAt: r.readiness_checked_at,
  } : null;
}

export interface Orderability {
  readonly schedule: StoreSchedule;
  /** When this fulfillment stops today (null = open past the look-ahead). */
  readonly closesAt: Date | null;
  readonly account: PaymentsAccountRow;
}

/** `payments.new_checkouts` (09 §3.2): stops new links and new payments. Capture, void and refund never look at it (ADM-009). */
export async function assertCheckoutsOpen(tx: PoolClient, store: StoreFacts): Promise<void> {
  if (!(await capabilityEnabled(tx, "payments.new_checkouts", { storeId: store.id, province: store.province, city: store.city }))) {
    throw new AppError("ORDERING_PAUSED", "Online ordering is paused right now");
  }
}

/** Throws the first failing precondition. Order matters: pause and hours before money, so the message is the useful one. */
export async function assertOrderable(
  tx: PoolClient, store: StoreFacts, fulfillment: Fulfillment, channel: CartChannel, now: Date,
): Promise<Orderability> {
  const pausedNow = store.status === "PAUSED" && (store.pausedUntil === null || store.pausedUntil > now);
  if (pausedNow) throw new AppError("STORE_PAUSED", "This restaurant has paused online orders", { store_slug: store.slug });
  if (fulfillment === "PICKUP" && !store.acceptsPickup) throw new AppError("FULFILLMENT_UNAVAILABLE", "Pickup is not offered here");
  // Zones, couriers and the provider switch are checked by the delivery part of the quote (fulfillment/deliveryForQuote).
  if (fulfillment === "DELIVERY" && !store.acceptsDelivery) throw new AppError("FULFILLMENT_UNAVAILABLE", "This restaurant does not deliver");
  const scope = { storeId: store.id, province: store.province, city: store.city };
  const channelKey = CHANNEL_CAPABILITY[channel];
  if (!(await capabilityEnabled(tx, "orders.new", scope)) || (channelKey && !(await capabilityEnabled(tx, channelKey, scope)))) {
    throw new AppError("ORDERING_PAUSED", "Online ordering is paused right now");
  }
  const schedule = await loadStoreSchedule(tx, store.id, store.timezone);
  const cutoff = asapCutoff({ schedule, instant: now, service: fulfillment, prepMinutes: store.prepMinutes, busyExtraMinutes: store.busyExtraMinutes });
  if (!cutoff.ok) throw new AppError("STORE_CLOSED", "This restaurant is closed for orders right now", { reason: cutoff.code });
  const account = await storePaymentsAccount(tx, store.id);
  if (!account || account.cardPaymentsStatus !== "active") {
    throw new AppError("MERCHANT_PAYMENTS_UNAVAILABLE", "This restaurant cannot take card payments right now");
  }
  return { schedule, closesAt: closingTimeAfter(schedule, now, fulfillment), account };
}
