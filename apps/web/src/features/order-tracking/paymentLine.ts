// The sentence about the customer's money, naming the card when we know it: "Charged to Visa ••4242." (07 UX-007).
// Other ways to pay, and orders from before the card was stored, keep the plain sentence.
import type { PaidCard } from "@maple/contracts";
import type { useT } from "@maple/i18n";
import type { PaymentKey } from "./trackingModel.ts";

type T = ReturnType<typeof useT>;

export function cardName(t: T, card: PaidCard): string {
  return t("track.card.name", { brand: t(`track.card.${card.brand}`), last4: card.last4 });
}

export function paymentLine(t: T, payment: PaymentKey, total: string, card: PaidCard | undefined): string {
  if (card && (payment === "charged" || payment === "refundComing" || payment === "partiallyRefunded" || payment === "refunded")) {
    return t(`track.paymentTo.${payment}`, { card: cardName(t, card) });
  }
  return t(`track.payment.${payment}`, { total });
}
