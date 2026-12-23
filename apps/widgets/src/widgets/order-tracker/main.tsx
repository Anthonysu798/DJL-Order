// Bundle entry: ui://maple/order-tracker.v1.html
import { mountWidget } from "../../shell/index.ts";
import { OrderTrackerView } from "./OrderTrackerView.tsx";

mountWidget("order-tracker", ({ outcome, bridge, timeZone }) => <OrderTrackerView outcome={outcome} bridge={bridge} timeZone={timeZone} />, 4);
