// Bundle entry: ui://maple/checkout-card.v1.html
import { mountWidget } from "../../shell/index.ts";
import { CheckoutCard } from "./CheckoutCard.tsx";

mountWidget("checkout-card", ({ outcome, bridge, timeZone }) => <CheckoutCard outcome={outcome} bridge={bridge} timeZone={timeZone} />, 2);
