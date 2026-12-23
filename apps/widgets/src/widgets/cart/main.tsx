// Bundle entry: ui://maple/cart.v1.html
import { mountWidget } from "../../shell/index.ts";
import { CartView } from "./CartView.tsx";

mountWidget("cart", ({ outcome, bridge }) => <CartView outcome={outcome} bridge={bridge} />, 4);
