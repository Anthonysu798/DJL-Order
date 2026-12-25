// The order's history as a line through time (specs/09 §5): when, a dot, and what changed as a sentence. The states and the
// event's own name stay the system's words, set in the fixed-width face, so they match logs and Stripe.
"use client";
import type { OrderTimeline } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Panel } from "@maple/ui";
import { ADMIN_TIME_ZONE, ConsoleEmpty } from "../admin-shell/index.ts";

type Event = OrderTimeline["events"][number];
const WHAT = ["FULFILLMENT", "PAYMENT", "REFUND", "POS", "DELIVERY", "EXCEPTION", "NOTE"] as const;
const WHO = { SYSTEM: "SYSTEM", CUSTOMER: "CUSTOMER", USER: "CUSTOMER", GUEST: "CUSTOMER", MERCHANT: "MERCHANT", ADMIN: "ADMIN", DRIVER: "DRIVER" } as const;
const isWho = (k: string): k is keyof typeof WHO => Object.hasOwn(WHO, k);

function Step({ e }: { readonly e: Event }) {
  const t = useT();
  const locale = useLocale();
  const known = WHAT.find((w) => w === e.dimension);
  const what = known ? t(`admin.order.what.${known}`) : e.dimension;
  const sentence = e.from && e.to ? t("admin.order.step.moved", { what, from: e.from, to: e.to }) : e.to ? t("admin.order.step.set", { what, to: e.to }) : what;
  const who = isWho(e.actor_kind) ? t(`admin.order.by.${WHO[e.actor_kind]}`) : e.actor_kind;
  return (
    <li className="group grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0 sm:grid-cols-[9.5rem_1rem_minmax(0,1fr)]">
      <time dateTime={e.at} className="m-tnum col-start-2 text-sm text-ink-subtle sm:col-start-1 sm:row-start-1 sm:pt-px sm:text-right">{formatScheduled(e.at, locale, ADMIN_TIME_ZONE)}</time>
      <span aria-hidden className="relative col-start-1 row-span-2 row-start-1 flex justify-center sm:col-start-2 sm:row-span-1">
        <span className="absolute top-3 -bottom-5 w-px bg-line group-last:hidden" />
        <span className="relative mt-1.5 size-2 rounded-full bg-ink" />
      </span>
      <div className="col-start-2 min-w-0 sm:col-start-3">
        <p className="text-[15px] break-words text-ink">{sentence}</p>
        <p className="text-sm break-words text-ink-subtle"><span className="m-code">{e.type}</span> · {who}</p>
      </div>
    </li>
  );
}

export function OrderEvents({ events }: { readonly events: OrderTimeline["events"] }) {
  const t = useT();
  return (
    <Panel title={t("admin.order.events")}>
      {events.length === 0 ? <ConsoleEmpty art="ticket" title={t("admin.order.noEvents")} /> : <ol>{events.map((e, i) => <Step key={i} e={e} />)}</ol>}
    </Panel>
  );
}
