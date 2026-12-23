// Bundle entry: ui://maple/checkout-card.v1.html
import { ErrorState } from "../../controls/index.ts";
import { isCheckoutLink } from "../../payloads/index.ts";
import { mountWidget } from "../../shell/index.ts";
import { CheckoutCardView } from "./CheckoutCardView.tsx";

mountWidget("checkout-card", ({ outcome, bridge }) =>
  isCheckoutLink(outcome.data) ? <CheckoutCardView data={outcome.data} bridge={bridge} /> : <ErrorState />, 2);
