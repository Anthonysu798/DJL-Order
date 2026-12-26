// One order that is still on its way: where it stands, when it was placed, the total, and the way to its own page. The
// list gives no time of arrival and does not say pickup or delivery, so the card shows neither; the order's page does.
"use client";
import { formatCents, formatClock, formatDay, formatScheduled, useLocale, useT } from "@maple/i18n";
import { ArrowRight01Icon, Icon } from "@maple/ui";
import Link from "next/link";
import { initialOf, stepAt, stepLooks, STEPS, type LiveOrder } from "./orderStages.ts";

const WORDS = { d: "wb-past", n: "wb-now", "": "" } as const;

export function LiveOrderCard({ order: o, timeZone }: { readonly order: LiveOrder; readonly timeZone: string }) {
  const t = useT();
  const locale = useLocale();
  const stage = t(`history.live.stage.${o.stage}`);
  const total = formatCents(o.total_cents, locale);
  const looks = stepLooks(o.stage);
  const late = stepAt(o.stage) >= 3;
  const label = t("history.live.trackLabel", { store: o.store_name, stage, when: formatScheduled(o.placed_at, locale, timeZone), total });
  return (
    <Link className="wb-live" href={`/o/${o.order_id}`} aria-label={label}>
      <span className="wb-live-top">
        <span className="wb-logo" aria-hidden="true">{initialOf(o.store_name)}</span>
        <span className="wb-live-m"><b>{o.store_name}</b><span>{o.items_summary}</span></span>
        <span className="oc-st live"><span className="oc-dot" />{stage}</span>
      </span>
      <span className="wb-live-mid">
        <span className="wb-live-eta">{t("history.live.placed", { day: formatDay(o.placed_at, locale, timeZone) })}<b><time dateTime={o.placed_at}>{formatClock(o.placed_at, locale, timeZone)}</time></b></span>
        <span className="wb-live-tot">{total}<span>{t("history.live.total")}</span></span>
        <span className="btn k d press wb-live-go">{t("history.live.track")}<Icon icon={ArrowRight01Icon} className="i s" /></span>
      </span>
      <span className="wb-live-segs" aria-hidden="true">{looks.map((look, i) => <i key={STEPS[i]} className={look || undefined} />)}</span>
      <span className="wb-live-st" aria-hidden="true">
        {STEPS.map((step, i) => {
          const look = looks[i] ?? "";
          const words = look === "n" ? stage : t(`history.live.step.${step}`);
          return <span key={step} className={[WORDS[look], look === "n" && late ? "wb-end" : ""].filter(Boolean).join(" ") || undefined}>{words}</span>;
        })}
      </span>
    </Link>
  );
}
