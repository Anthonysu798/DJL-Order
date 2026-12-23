// The first thing on Today: the real orders waiting for acceptance, on the same card and sheets as the board.
"use client";
import { useT } from "@maple/i18n";
import { buttonVariants, EmptyState, KitchenIcon } from "@maple/ui";
import Link from "next/link";
import { BoardCard, type LiveOrders } from "../order-board/index.ts";

/** Today stays a summary: the soonest few here, the rest on the board. */
const SHOWN = 4;

export function NeedsYouNow({ live, timeZone }: { readonly live: LiveOrders; readonly timeZone: string }) {
  const t = useT();
  const orders = live.orders.filter((o) => o.status === "PLACED" || o.cancel_requested);
  const more = orders.length - SHOWN;
  return (
    <section aria-labelledby="needs-you" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="needs-you" className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-[22px] font-medium tracking-[-0.01em] text-ink">
          {t("today.needsYou.title")}
          {orders.length ? (
            <span className="inline-flex items-center gap-1.5 font-sans text-[15px] font-normal text-ink-subtle">
              {t("today.needsYou.waiting", { count: orders.length })}
            </span>
          ) : null}
        </h2>
        <Link href="/m/orders" className="inline-flex min-h-11 shrink-0 items-center rounded-sm text-[15px] whitespace-nowrap text-accent underline-offset-4 hover:underline">
          {t("today.needsYou.openBoard")}
        </Link>
      </div>
      {orders.length === 0 ? (
        <div className="m-card px-5"><EmptyState compact icon={KitchenIcon} title={t("today.needsYou.none")} /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {orders.slice(0, SHOWN).map((o) => (
            <BoardCard key={o.order_id} order={o} nowMs={live.nowMs} timeZone={timeZone} busy={live.actions.busyId === o.order_id} pulse={live.alert.pulse.has(o.order_id)} unsent={live.actions.pending.get(o.order_id)?.action.kind}
              onOpen={(kind) => live.openSheet(o, kind)} onRun={(action) => void live.actions.run(o, action)} />
          ))}
        </div>
      )}
      {more > 0 ? <Link href="/m/orders" className={buttonVariants({ variant: "secondary" })}>{t("today.needsYou.more", { count: more })}</Link> : null}
    </section>
  );
}
