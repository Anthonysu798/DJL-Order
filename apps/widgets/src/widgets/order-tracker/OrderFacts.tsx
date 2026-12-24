// The two things someone waiting wants: the time, and the code to show. Then who brings it, or where to collect it.
import { useLocale, useT } from "@maple/i18n/agent";
import { formatTime } from "../../format/index.ts";
import type { OrderStatus } from "../../payloads/index.ts";

/** The restaurant's zone when the server sent one (a valid-looking IANA name), else the host's (M8 A10). */
export function storeZone(order: OrderStatus): string | undefined {
  const z = order.store_timezone;
  return typeof z === "string" && /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){1,2}$/.test(z) ? z : undefined;
}

function Fact({ label, value, code = false }: { readonly label: string; readonly value: string; readonly code?: boolean }) {
  return (
    <div className="w-stack">
      <dt className="w-small">{label}</dt>
      <dd className={code ? "w-figure w-code" : "w-figure"}>{value}</dd>
    </div>
  );
}

const WAITING = new Set<OrderStatus["stage"]>(["WAITING_FOR_RESTAURANT", "PREPARING", "READY_FOR_PICKUP", "COURIER_ON_THE_WAY_TO_RESTAURANT", "OUT_FOR_DELIVERY"]);

export function OrderFacts({ order, timeZone }: { readonly order: OrderStatus; readonly timeZone: string | undefined }) {
  const t = useT();
  const locale = useLocale();
  const pickup = order.fulfillment === "PICKUP";
  // A time that is over says nothing: "ready about 12:20" under "Ready for pickup" only raises a question.
  const time = order.eta && WAITING.has(order.stage) && order.stage !== "READY_FOR_PICKUP" ? formatTime(order.eta, locale, timeZone) : null;
  if (!time && !order.pickup_code && !order.dropoff_code && !order.pickup_address && !order.courier_name) return null;
  return (
    <div className="w-stack">
      {(time || order.pickup_code || order.dropoff_code) && (
        <dl className="w-facts">
          {time && <Fact label={t(pickup ? "agent.widget.readyLabel" : "agent.widget.arrivesLabel")} value={time} />}
          {order.pickup_code && <Fact label={t("agent.widget.pickupCode")} value={order.pickup_code} code />}
          {order.dropoff_code && <Fact label={t("agent.widget.doorCode")} value={order.dropoff_code} code />}
        </dl>
      )}
      {order.pickup_address && <p className="w-muted">{order.pickup_address}</p>}
      {order.courier_name && <p className="w-muted">{t("agent.widget.carriedBy", { name: order.courier_name })}</p>}
    </div>
  );
}

/** The restaurant could not take it: up to three open places nearby (EC-080, EC-084). The message carries the slug only. */
export function Alternatives({ order, onOpen }: { readonly order: OrderStatus; readonly onOpen: (slug: string) => void }) {
  const t = useT();
  if (!order.alternatives?.length) return null;
  return (
    <section className="w-section" aria-labelledby="w-instead-title">
      <h3 id="w-instead-title" className="w-section__title">{t("agent.widget.nearbyOpen")}</h3>
      <ul className="w-list">
        {order.alternatives.map((a) => (
          <li key={a.slug}>
            <button type="button" className="w-tap" onClick={() => onOpen(a.slug)}>
              <span className="w-name">{a.name}</span>
              {a.ready_in_min !== undefined && <span className="w-small w-num">{t("agent.widget.readyIn", { minutes: a.ready_in_min })}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
