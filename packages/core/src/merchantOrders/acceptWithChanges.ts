// Accept with changes (08 §4.3, 04 §6): staff remove unavailable items while accepting. The order is repriced by the
// domain from the quoted inputs (same fee policy, tax rules, tip and delivery fee), the removals are recorded
// append-only, and the capture is for the new total with the quoted application fee. More than half the food → refuse.
import { AppError, type BoardOrder, type ChangesPreview } from "@maple/contracts";
import {
  aggregateTax, applyCredit, courierBilledTo, creditThatFits, priceCart, taxRulesOf, repriceAfterRemovals, type FeePolicy, type PriceCartInput, type Province, type RepriceResult, type MenuTaxCategory,
} from "@maple/domain";
import type { PoolClient } from "pg";
import type { MerchantActor } from "../access/index.ts";
import { mappingDomainErrors } from "../cart/index.ts";
import { loadQuote } from "../quote/index.ts";
import { acceptOnce, markAccepted } from "./acceptOrder.ts";
import { onOrder, orderEvent, type ActionContext, type BoardDeps, type TapInput } from "./orderAction.ts";

export interface Removal { readonly orderItemId: string; readonly quantity: number }
export interface AcceptWithChangesInput extends TapInput { readonly prepMinutes: number; readonly removals: readonly Removal[] }

interface ItemRow { id: string; quantity: number; unit_price_cents: string; tax_category: MenuTaxCategory | null }

async function feePolicy(tx: PoolClient, id: string): Promise<FeePolicy> {
  const { rows } = await tx.query<{ payer: "CUSTOMER" | "MERCHANT" | "NONE"; amount_cents: string }>("SELECT payer, amount_cents FROM fee_policies WHERE id = $1", [id]);
  const r = rows[0];
  if (!r) throw new AppError("INTERNAL", "The order's fee policy is missing");
  return r.payer === "NONE" ? { payer: "MERCHANT", amountCents: 0n } : { payer: r.payer, amountCents: BigInt(r.amount_cents) };
}

/** Rebuilds the quoted pricing input. Tax category comes from the menu item the line was ordered from. */
async function quotedInput(ctx: ActionContext): Promise<PriceCartInput> {
  const quote = (await loadQuote(ctx.tx, ctx.order.quote_id)).body;
  const items = await ctx.tx.query<ItemRow>(
    `SELECT i.id, i.quantity, i.unit_price_cents, m.tax_category FROM order_items i LEFT JOIN menu_items m ON m.id = i.menu_item_id
     WHERE i.order_id = $1 ORDER BY i.id`, [ctx.order.id]);
  const store = await ctx.tx.query<{ province: Province; delivery_mode: string | null }>(
    "SELECT s.province, o.delivery_mode FROM orders o JOIN stores s ON s.id = o.store_id WHERE o.id = $1", [ctx.order.id]);
  const facts = store.rows[0];
  if (!facts) throw new AppError("NOT_FOUND", "Order not found");
  return {
    lines: items.rows.map((i) => ({
      lineId: i.id, unitPriceCents: BigInt(i.unit_price_cents), qty: i.quantity, options: [], // unit price already includes options
      taxCategory: i.tax_category ?? "PREPARED_FOOD",
    })),
    feePolicy: await feePolicy(ctx.tx, quote.fee_policy_id), taxRules: taxRulesOf(quote.tax_rules_version), // EC-041
    province: facts.province, fulfillment: quote.fulfillment,
    ...(quote.fulfillment === "DELIVERY"
      ? { delivery: { customerFeeCents: BigInt(quote.delivery_fee_cents), mode: facts.delivery_mode === "MERCHANT_DRIVERS" ? "MERCHANT_DRIVERS" : "PLATFORM_COURIER_API",
        billedTo: courierBilledTo(quote), restaurantSubsidyCents: BigInt(quote.delivery?.restaurant_subsidy_cents ?? 0) } as const }
      : {}),
    ...(quote.tip_cents > 0 ? { tip: { amountCents: BigInt(quote.tip_cents) } } : {}),
    ...(quote.discount_cents > 0 ? { discountCents: BigInt(quote.discount_cents) } : {}),
  };
}

/** The food is priced again in full; then the customer's credit comes off, never so far that less than $1.00 is charged (EC-253). */
async function reprice(ctx: ActionContext, removals: readonly Removal[]): Promise<RepriceResult> {
  const credit = BigInt((await ctx.tx.query<{ cents: number }>("SELECT credit_cents AS cents FROM orders WHERE id = $1", [ctx.order.id])).rows[0]?.cents ?? 0);
  const base = await quotedInput(ctx);
  const original = await mappingDomainErrors(async () => priceCart(base));
  // The rebuilt input must reproduce what the customer authorized, to the cent; otherwise never capture from it.
  if (original.totalCents - credit !== BigInt(ctx.order.total_cents)) throw new AppError("INTERNAL", "This order cannot be repriced; accept it as is or reject it");
  const map = new Map<string, number>();
  for (const r of removals) map.set(r.orderItemId, (map.get(r.orderItemId) ?? 0) + r.quantity);
  return mappingDomainErrors(async () => {
    const r = repriceAfterRemovals({ base, original, removals: map });
    if (credit === 0n) return r;
    const priced = applyCredit(r.priced, creditThatFits(credit, r.priced.totalCents));
    return { ...r, priced, captureCents: priced.totalCents, applicationFeeCents: priced.applicationFeeCents, reductionCents: BigInt(ctx.order.total_cents) - priced.totalCents };
  });
}

export async function previewChanges(deps: BoardDeps, actor: MerchantActor, orderId: string, removals: readonly Removal[]): Promise<ChangesPreview> {
  return onOrder(deps, actor, orderId, { minimum: "STAFF", expectedVersion: null }, async (ctx) => {
    try {
      const r = await reprice(ctx, removals);
      return { new_total_cents: Number(r.captureCents), reduction_cents: Number(r.reductionCents), allowed: true };
    } catch (error) {
      if (error instanceof AppError && error.code === "CHANGES_TOO_LARGE") return { new_total_cents: 0, reduction_cents: 0, allowed: false };
      throw error;
    }
  });
}

export async function acceptWithChanges(deps: BoardDeps, actor: MerchantActor, input: AcceptWithChangesInput): Promise<BoardOrder> {
  return acceptOnce(deps, actor, "accept-with-changes", input, async (ctx) => {
    if (ctx.order.fulfillment_status !== "PLACED") throw new AppError("INVALID_TRANSITION", "Only a new order can be accepted");
    const r = await reprice(ctx, input.removals);
    const kept = new Map(r.lines.map((l) => [l.lineId, l.qty]));
    for (const line of (await quotedInput(ctx)).lines) {
      const removed = line.qty - (kept.get(line.lineId) ?? 0);
      if (removed > 0) {
        await ctx.tx.query("INSERT INTO order_item_removals (order_id, order_item_id, quantity, removed_by, created_at) VALUES ($1, $2, $3, $4, $5)",
          [ctx.order.id, line.lineId, removed, actor.userId, ctx.now]);
      }
    }
    const p = r.priced;
    await ctx.tx.query(
      `UPDATE orders SET subtotal_cents = $2, discount_cents = $3, tax_cents = $4, total_cents = $5, tax_breakdown = $6, credit_cents = $7, version = version + 1 WHERE id = $1`,
      [ctx.order.id, p.subtotalCents, p.discountCents, p.taxCents, p.totalCents, JSON.stringify(aggregateTax(p.taxBreakdown)), p.credit?.creditCents ?? 0n]);
    await orderEvent(ctx, { type: "order.items_removed", dimension: "NOTE", data: { reduction_cents: r.reductionCents.toString(), new_total_cents: p.totalCents.toString() } });
    await markAccepted(ctx, input.prepMinutes, { amountCents: Number(r.captureCents), feeCents: Number(r.applicationFeeCents) });
  });
}
