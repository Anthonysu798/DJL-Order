// Order injection (specs/02 §10.3, POS-003/POS-004) and the pre-injection price check (POS-005).
// Steps, each idempotent so a retry with the same effect key replays rather than duplicates:
//  1. CreateOrder   idempotency_key = effectKey, reference_id = short code, source.name = "DJL Order",
//                   metadata.maple_effect_key = effectKey (used by lookupOrder).
//  2. CreatePayment source_id "EXTERNAL", external_details.type "EXTERNAL", amount = Square's order total_money,
//                   autocomplete false (required before PayOrder).
//  3. PayOrder      applies the external payment so the order is "paid" and appears on Square POS / KDS.
// Docs: https://developer.squareup.com/reference/square/orders-api/create-order
//       https://developer.squareup.com/docs/payments-api/take-payments/external-payments
//       https://developer.squareup.com/docs/orders-api/pay-for-orders
//       https://developer.squareup.com/reference/square/orders-api/calculate-order
// Needs OAuth scope PAYMENTS_WRITE in addition to 02 §10.3's list (decision-log item for the caller).
import { PosAdapterError } from "../posAdapterError.ts";
import type { PosConnectionRef, PosOrderDTO, PosOrderValidation, PosSubmitResult } from "../types.ts";
import { buildSquareOrder, SQUARE_SOURCE_NAME, validateEffectKey } from "./buildSquareOrder.ts";
import { cadCents } from "./catalogIndex.ts";
import { derivedKey, toOrderStatus } from "./orderStatus.ts";
import type { SquareHttp } from "./squareHttp.ts";
import type { SqMoney, SqOrder } from "./squareTypes.ts";

interface OrderResponse { readonly order?: SqOrder }
interface PaymentResponse { readonly payment?: { readonly id?: string } }

function requireOrder(res: OrderResponse, step: string): SqOrder & { id: string } {
  const order = res.order;
  if (!order || typeof order.id !== "string") {
    throw new PosAdapterError("UNAVAILABLE", `Square ${step} returned no order`, { outcomeUnknown: true });
  }
  return order as SqOrder & { id: string };
}

async function recordExternalPayment(http: SquareHttp, conn: PosConnectionRef, order: SqOrder & { id: string }, dto: PosOrderDTO, effectKey: string): Promise<string> {
  const total = cadCents(order.total_money);
  if (!total.ok) throw new PosAdapterError("REJECTED", `Square order total unusable (${total.reason}); not marked paid`);
  const res = await http.request<PaymentResponse>(conn.accessToken, {
    method: "POST",
    path: "/v2/payments",
    mutating: true,
    body: {
      idempotency_key: derivedKey("pay", effectKey),
      source_id: "EXTERNAL",
      amount_money: { amount: total.cents, currency: "CAD" },
      order_id: order.id,
      location_id: conn.externalLocationId,
      autocomplete: false,
      reference_id: dto.shortCode,
      external_details: { type: "EXTERNAL", source: SQUARE_SOURCE_NAME, source_id: dto.shortCode },
    },
  });
  const id = res.payment?.id;
  if (typeof id !== "string") throw new PosAdapterError("UNAVAILABLE", "Square CreatePayment returned no payment", { outcomeUnknown: true });
  return id;
}

export async function submitSquareOrder(http: SquareHttp, conn: PosConnectionRef, dto: PosOrderDTO, effectKey: string): Promise<PosSubmitResult> {
  validateEffectKey(effectKey);
  const created = requireOrder(
    await http.request<OrderResponse>(conn.accessToken, {
      method: "POST",
      path: "/v2/orders",
      mutating: true,
      body: { idempotency_key: effectKey, order: buildSquareOrder(dto, conn.externalLocationId, effectKey) },
    }),
    "CreateOrder",
  );
  if ((created.tenders?.length ?? 0) > 0) return { externalOrderId: created.id, status: toOrderStatus(created) }; // replay of a finished submit
  const paymentId = await recordExternalPayment(http, conn, created, dto, effectKey);
  const paid = requireOrder(
    await http.request<OrderResponse>(conn.accessToken, {
      method: "POST",
      path: `/v2/orders/${encodeURIComponent(created.id)}/pay`,
      mutating: true,
      body: { idempotency_key: derivedKey("payorder", effectKey), payment_ids: [paymentId] },
    }),
    "PayOrder",
  );
  return { externalOrderId: paid.id, status: toOrderStatus(paid) };
}

function sumCad(monies: readonly (SqMoney | undefined)[]): number {
  let total = 0;
  for (const m of monies) {
    if (m === undefined) continue;
    const c = cadCents(m);
    if (!c.ok) throw new PosAdapterError("REJECTED", `Square calculated price unusable (${c.reason})`);
    total += c.cents;
  }
  return total;
}

/** Read-only CalculateOrder; compares Square's menu price for the lines with ours (difference > 1 cent = mismatch). */
export async function validateSquareOrder(http: SquareHttp, conn: PosConnectionRef, dto: PosOrderDTO): Promise<PosOrderValidation> {
  const res = await http.request<OrderResponse>(conn.accessToken, {
    method: "POST",
    path: "/v2/orders/calculate",
    mutating: false,
    body: { order: buildSquareOrder(dto, conn.externalLocationId, "", true) },
  });
  const lines = res.order?.line_items ?? [];
  // variation_total_price_money = base × qty; modifiers' total_price_money add on top. Both exclude additive tax.
  const posSubtotalCents = sumCad(lines.flatMap((l) => [l.variation_total_price_money, ...(l.modifiers ?? []).map((m) => m.total_price_money)]));
  return { posSubtotalCents, matches: Math.abs(posSubtotalCents - dto.foodSubtotalCents) <= 1 };
}
