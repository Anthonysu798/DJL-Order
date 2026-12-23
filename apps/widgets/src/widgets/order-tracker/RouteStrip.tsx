// Route strip: an ordered list, so screen readers hear "3 of 4"; the current stop carries aria-current="step".
import { useT } from "@maple/i18n/agent";
import type { OrderStatus } from "../../payloads/index.ts";
import { routeFor } from "./route.ts";

export function RouteStrip({ order }: { readonly order: Pick<OrderStatus, "stage" | "fulfillment"> }) {
  const t = useT();
  const stops = routeFor(order);
  return (
    <ol className="w-route" aria-label={t("agent.widget.orderProgress")}>
      {stops.map((stop) => (
        <li key={stop.key} className={`w-stop w-stop--${stop.state}`} aria-current={stop.state === "current" ? "step" : undefined}>
          <span className="w-stop__mark" aria-hidden="true" />
          <span>{stop.state === "stopped" ? t(`agent.stage.${order.stage}`) : t(`agent.widget.stop.${stop.key}`)}</span>
        </li>
      ))}
    </ol>
  );
}
