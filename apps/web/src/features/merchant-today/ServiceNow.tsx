// The dark panel on Today: every live order by the step it is at, as one row of lit blocks per step.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { cn, Panel, RollingNumber } from "@maple/ui";

/** Blocks drawn per row; the number beside them always says the whole count. */
const BLOCKS = 8;

export function ServiceNow({ orders, missed, className }: { readonly orders: readonly BoardOrder[]; readonly missed: number; readonly className?: string }) {
  const t = useT();
  const count = (...status: BoardOrder["status"][]) => orders.filter((o) => status.includes(o.status)).length;
  const rows = [
    { key: "waiting", count: count("PLACED"), lit: "m-heat-x" },
    { key: "preparing", count: count("ACCEPTED", "PREPARING"), lit: "bg-series-1" },
    { key: "ready", count: count("READY"), lit: "bg-success" },
    { key: "outForDelivery", count: count("OUT_FOR_DELIVERY"), lit: "bg-series-2" },
    { key: "missed", count: missed, lit: "m-red" },
  ] as const;
  return (
    <Panel tone="night" title={t("today.service.title")} {...(className ? { className } : {})}>
      <dl className="flex flex-col gap-4">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-4 gap-y-2">
            <dt className="text-[15px] text-ink-muted">{t(`today.service.${r.key}`)}</dt>
            <dd className={cn("m-figure row-span-2 text-[34px]", r.count === 0 ? "text-ink-subtle" : "text-ink")}><RollingNumber value={String(r.count)} /></dd>
            <div aria-hidden className="flex gap-1">
              {Array.from({ length: BLOCKS }, (_, i) => (
                <span key={i} className={cn("h-2 flex-1 rounded-full transition-colors duration-500", i < r.count ? r.lit : "bg-sunken")} style={{ transitionDelay: `${i * 40}ms` }} />
              ))}
            </div>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
