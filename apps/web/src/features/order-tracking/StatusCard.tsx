// The card at the top of the order page (07 UX-007), as the approved design draws it: whose order it is, a small status
// pill, the headline, then the one thing to read at a glance (the time, or the code to say across a counter), a picture
// of the stage, and the stops. Every word and time comes from the tracking API; there is no map, because the API has no
// positions.
"use client";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { HelpCircleIcon, Icon, Store01Icon } from "@maple/ui";
import Link from "next/link";
import type { CSSProperties } from "react";
import bag from "./art/bag.webp";
import cooking from "./art/cooking.webp";
import handoff from "./art/handoff.webp";
import scooter from "./art/scooter.webp";
import ticket from "./art/ticket.webp";
import { OrderSteps } from "./OrderSteps.tsx";
import { stageLook, stepStates, type ArtKey } from "./stageLook.ts";
import { isEndedStage, type TrackedOrder, type TrackingView } from "./trackingModel.ts";

/** Our own drawings, 272 px for a 136 px circle. Decorative: the headline beside them says the same thing. */
const ART: Record<ArtKey, { readonly src: string }> = { ticket, cooking, bag, scooter, handoff };

/** The headline and the line under it. An order the restaurant brings itself never says "courier" (05 §5). */
export function statusWords(t: ReturnType<typeof useT>, order: TrackedOrder, view: TrackingView): { readonly title: string; readonly detail: string } {
  const store = order.store_name;
  if (order.no_courier) return { title: t("track.noCourier.title"), detail: t("track.noCourier.detail", { store }) };
  if (view.ownDriver && order.stage === "COURIER_ON_THE_WAY_TO_RESTAURANT") return { title: t("track.driver.ready"), detail: t("track.driver.readyDetail", { store }) };
  const title = t(`track.stage.${view.headline}`, { store });
  if (view.ownDriver && order.stage === "OUT_FOR_DELIVERY" && order.courier_name) return { title, detail: t("track.driver.onTheWay", { name: order.courier_name, store }) };
  return { title, detail: t(`track.detail.${view.headline === "COMPLETED_DELIVERY" ? "DELIVERED" : view.headline}`, { store }) };
}

/**
 * Only the holder of the tracking link sees a code (DLV-001, DLV-017): for the counter, or for the restaurant's driver.
 * One box per character, large enough to read across a counter; a screen reader gets the characters one by one.
 */
function HandoverCode({ code, at }: { readonly code: string; readonly at: "counter" | "door" }) {
  const t = useT();
  const chars = Array.from(code);
  return (
    <section aria-labelledby={`track-code-${at}`} className="oc-code">
      <h2 id={`track-code-${at}`}>{t(at === "counter" ? "track.pickupCode.title" : "track.driver.codeTitle")}</h2>
      <p className="m">{t(at === "counter" ? "track.pickupCode.hint" : "track.driver.codeHint")}</p>
      <p className="code">
        <span className="cx-sr">{chars.join(" ")}</span>
        {chars.map((c, i) => <b key={`${i}-${c}`} aria-hidden style={{ "--i": i } as CSSProperties}>{c}</b>)}
      </p>
    </section>
  );
}

export interface StatusCardProps {
  readonly orderId: string;
  readonly order: TrackedOrder;
  readonly view: TrackingView;
  /** Falls back to the code the checkout remembered when the status has none. */
  readonly code: string | null;
  readonly timeZone: string;
}

export function StatusCard({ orderId, order, view, code, timeZone }: StatusCardProps) {
  const t = useT();
  const locale = useLocale();
  const words = statusWords(t, order, view);
  const look = stageLook(order, view);
  // "New" is what the restaurant calls it; the customer has sent an order.
  const states = stepStates(view.stops, view.current, view.ended !== null, isEndedStage(order.stage));
  const steps = view.stops.map((key, i) => ({ key, label: key === "new" ? t("track.sent") : t(`orders.route.${key}`), state: states[i] ?? "todo" }));
  // Once ready, "ready around" is old news; the server still sends eta until the order ends.
  const eta = order.eta && !order.no_courier && order.stage !== "READY_FOR_PICKUP" ? formatClock(order.eta, locale, timeZone) : null;
  const counter = view.showPickupCode ? order.pickup_code : undefined;
  const door = view.showDropoffCode ? order.dropoff_code : undefined;
  const art = look.art ? ART[look.art] : null;
  const mode = t(`orders.fulfillment.${view.line}`);
  return (
    <section className="oc" aria-labelledby="track-status">
      <div className="oc-top">
        <span className="oc-logo" aria-hidden><Icon icon={Store01Icon} className="i" /></span>
        <div className="oc-id">
          <p className="oc-n" title={order.store_name}>{order.store_name}</p>
          <p className="m">{code ? <>{t("track.orderCode", { code })} · </> : null}{mode}</p>
        </div>
        <Link href={`/help/orders/${orderId}`} className="btn w d press oc-help"><Icon icon={HelpCircleIcon} className="i s" />{t("tracking.help")}</Link>
      </div>
      <div className="oc-main">
        <div className="oc-tx">
          <p className={look.tone === "idle" ? "oc-st" : `oc-st ${look.tone}`}><span className="oc-dot" />{t(`tracking.pill.${look.pill}`)}</p>
          <h1 id="track-status" className="oc-h">{words.title}</h1>
          <p className="m oc-sub">{words.detail}</p>
          {eta ? <p className="oc-eta"><span className="m oc-sub">{t(`track.eta.${view.line}`)}</span> <span className="oc-time">{eta}</span></p> : null}
          {order.courier_url ? <p className="oc-sub"><a className="btn w d press" href={order.courier_url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{t("track.courierPage")}</a></p> : null}
          {counter ? <HandoverCode code={counter} at="counter" /> : null}
          {door ? <HandoverCode code={door} at="door" /> : null}
        </div>
        {art ? <span className="oc-stage" aria-hidden><img key={look.art} className="oc-art" src={art.src} width={136} height={136} alt="" decoding="async" /></span> : null}
      </div>
      <OrderSteps steps={steps} current={view.current} label={t("orders.route.label")} now={t("tracking.now")} ended={view.ended ? t(`track.ended.${view.ended}`) : undefined} />
    </section>
  );
}
