// Bundle entry: ui://maple/cart.v1.html
import { mountWidget } from "../../shell/index.ts";
import { CartView } from "./CartView.tsx";

mountWidget("cart", ({ outcome, bridge, timeZone }) => <CartView outcome={outcome} bridge={bridge} timeZone={timeZone} />, 4);
