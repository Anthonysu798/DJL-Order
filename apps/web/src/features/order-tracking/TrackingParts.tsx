// Pieces of the tracking page (07 UX-007): the status with its time or code and the steps, where to collect it, and the
// bill with the all-in total. Money is the server's `total_cents`, only formatted here (AGENTS §5).
"use client";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { AmountRow, buttonVariants, CodeDisplay, Icon, LocationIcon, Section } from "@maple/ui";
import Link from "next/link";
import { directionsLink } from "../map-link/index.ts";
import { PAGE_TITLE, PART } from "../plain-page/index.ts";
import { OrderSteps } from "./OrderSteps.tsx";
import { paymentLine } from "./paymentLine.ts";
import type { TrackedOrder, TrackingView } from "./trackingModel.ts";

/** The headline and the line under it. An order the restaurant brings itself never says "courier" (05 §5). */
export function statusWords(t: ReturnType<typeof useT>, order: TrackedOrder, view: TrackingView): { readonly title: string; readonly detail: string } {
  const store = order.store_name;
  if (order.no_courier) return { title: t("track.noCourier.title"), detail: t("track.noCourier.detail", { store }) };
  if (view.ownDriver && order.stage === "COURIER_ON_THE_WAY_TO_RESTAURANT") return { title: t("track.driver.ready"), detail: t("track.driver.readyDetail", { store }) };
  const title = t(`track.stage.${view.headline}`, { store });
  if (view.ownDriver && order.stage === "OUT_FOR_DELIVERY" && order.courier_name) return { title, detail: t("track.driver.onTheWay", { name: order.courier_name, store }) };
  return { title, detail: t(`track.detail.${view.headline === "COMPLETED_DELIVERY" ? "DELIVERED" : view.headline}`, { store }) };
}

/** What to read across a counter: a time or a code, the largest thing on the page. */
const FIGURE = "m-tnum mt-1 block text-[44px] leading-none font-medium tracking-[-0.02em] text-ink";

export function StatusBlock({ order, view, code, timeZone }: {
  readonly order: TrackedOrder; readonly view: TrackingView; readonly code: string | null; readonly timeZone: string;
}) {
  const t = useT();
  const locale = useLocale();
  const store = order.store_name;
  // "New" is what the restaurant calls it; the customer has sent an order.
  const stops = view.stops.map((key) => ({ key, label: key === "new" ? t("track.sent") : t(`orders.route.${key}`) }));
  // Once ready, "ready around" is old news; the server still sends eta until the order ends.
  const eta = order.eta && !order.no_courier && order.stage !== "READY_FOR_PICKUP" ? formatClock(order.eta, locale, timeZone) : null;
  const words = statusWords(t, order, view);
  const door = view.showDropoffCode ? order.dropoff_code : undefined;
  const counter = view.showPickupCode ? order.pickup_code : undefined;
  return (
    <section aria-labelledby="track-status">
      <p className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-[15px] text-ink-muted">
        <span className="max-w-[28ch] truncate font-medium text-ink" title={store}>{store}</span>
        <span>· {t(`orders.fulfillment.${view.line}`)}</span>
        {code ? <span className="m-tnum">· {t("track.orderCode", { code })}</span> : null}
      </p>
      <h1 id="track-status" className={`${PAGE_TITLE} mt-2`}>{words.title}</h1>
      <p className="mt-2 max-w-[56ch] text-[15px] text-ink-muted">{words.detail}</p>
      <div className="flex flex-wrap items-start gap-x-14">
        {eta ? <p className="mt-7"><span className="block text-sm text-ink-muted">{t(`track.eta.${view.line}`)}</span> <span className={FIGURE}>{eta}</span></p> : null}
        {counter ? <HandoverCode code={counter} at="counter" /> : null}
        {door ? <HandoverCode code={door} at="door" /> : null}
      </div>
      <OrderSteps steps={stops} current={view.current} label={t("orders.route.label")} ended={view.ended ? t(`track.ended.${view.ended}`) : undefined} />
    </section>
  );
}

/** Only the holder of the tracking link sees a code (DLV-001, DLV-017): for the counter, or for the restaurant's driver. */
function HandoverCode({ code, at }: { readonly code: string; readonly at: "counter" | "door" }) {
  const t = useT();
  return (
    <section aria-labelledby={`track-code-${at}`} className="mt-7 flex flex-col">
      <h2 id={`track-code-${at}`} className="text-sm text-ink-muted">{t(at === "counter" ? "track.pickupCode.title" : "track.driver.codeTitle")}</h2>
      <p className="order-last mt-2 max-w-[40ch] text-sm text-ink-subtle">{t(at === "counter" ? "track.pickupCode.hint" : "track.driver.codeHint")}</p>
      <CodeDisplay code={code} size="lg" className="mt-1 font-sans text-[44px] font-medium" />
    </section>
  );
}

/** Where to collect it, and the way there (07 §6). */
export function PickupPlace({ address }: { readonly address: string }) {
  const t = useT();
  return (
    <section aria-labelledby="track-pickup-place" className={`${PART} flex flex-wrap items-start justify-between gap-x-6 gap-y-4`}>
      <div className="min-w-0 flex-1 basis-56">
        <h2 id="track-pickup-place" className="text-xl leading-7 font-bold text-ink">{t("track.pickupPlace.title")}</h2>
        <p className="mt-1 text-[15px] break-words text-ink-muted">{address}</p>
      </div>
      <a href={directionsLink(address)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "secondary", shape: "key" })}><Icon icon={LocationIcon} />{t("track.pickupPlace.directions")}</a>
    </section>
  );
}

/** The restaurant said no or never answered: somewhere else to eat, one tap away (EC-080, EC-084). */
export function AlternativesPanel({ stores }: { readonly stores: NonNullable<TrackedOrder["alternatives"]> }) {
  const t = useT();
  return (
    <Section className={PART} title={t("track.alternatives.title")} description={t("track.alternatives.lead")}>
      <ul className="-my-3 divide-y divide-line">
        {stores.map((s) => (
          <li key={s.slug} className="flex min-h-11 items-baseline justify-between gap-4 py-3 text-[15px]">
            <Link href={`/s/${s.slug}`} className="min-w-0 font-medium break-words text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">{s.name}</Link>
            {s.ready_in_min ? <span className="m-tnum shrink-0 text-ink-muted">{t("track.alternatives.ready", { minutes: s.ready_in_min })}</span> : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The bill, closed like a guest check. `receipt`: the link to the full one, once there is something to show. */
export function OrderBill({ order, view, timeZone, receipt }: { readonly order: TrackedOrder; readonly view: TrackingView; readonly timeZone: string; readonly receipt: string | null }) {
  const t = useT();
  const locale = useLocale();
  const total = formatCents(order.total_cents, locale);
  return (
    <Section title={t("track.summary.title")}
      description={order.placed_at ? <span className="m-tnum">{t("track.placedAt", { time: formatClock(order.placed_at, locale, timeZone) })}</span> : undefined}
      actions={receipt ? <Link href={receipt} className={buttonVariants({ variant: "ghost", shape: "key", className: "-mr-4" })}>{t("track.receipt.view")}</Link> : undefined}>
      <p className="text-[15px] break-words text-ink">{order.items_summary}</p>
      {order.credit_cents ? <dl className="mt-4"><AmountRow label={t("common.money.credit")} value={formatCents(-order.credit_cents, locale, { signed: true })} /></dl> : null}
      <dl className="m-bottom-line mt-5 flex items-baseline justify-between gap-4">
        <dt className="text-[17px] font-medium text-ink">{t("track.summary.total")}</dt>
        <dd className="m-tnum text-[28px] leading-none font-medium text-ink">{total}</dd>
      </dl>
      <p className="mt-3 text-sm text-ink-subtle">{paymentLine(t, view.payment, total, order.card)}</p>
    </Section>
  );
}
