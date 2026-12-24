// The checkout-card resource serves two tools: quote_order brings a total to agree to (the cart card with its ways to
// pay), create_checkout_link brings the link.
import { ErrorState } from "../../controls/index.ts";
import { isCheckoutLink, isQuote } from "../../payloads/index.ts";
import type { WidgetContext } from "../../shell/index.ts";
import { CartView } from "../cart/CartView.tsx";
import { CheckoutCardView } from "./CheckoutCardView.tsx";

export function CheckoutCard({ outcome, bridge, timeZone }: Pick<WidgetContext, "outcome" | "bridge" | "timeZone">) {
  if (isCheckoutLink(outcome.data)) return <CheckoutCardView data={outcome.data} bridge={bridge} />;
  return isQuote(outcome.data) ? <CartView outcome={outcome} bridge={bridge} timeZone={timeZone} /> : <ErrorState />;
}
