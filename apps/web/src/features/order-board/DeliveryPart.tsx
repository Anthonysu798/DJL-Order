// Who brings a delivery order to the door (05 §4.3, §5): one line of words on the card, what the driver reported, and the
// step staff can take. Couriers are booked by DJL Order; the restaurant's own driver is picked here.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { AlertIcon, Button, DeliveryIcon, Icon } from "@maple/ui";
import type { CardActionsProps } from "./CardActions.tsx";

export function DeliveryLine({ order, timeZone, manager = false }: { readonly order: BoardOrder; readonly timeZone: string; readonly manager?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const d = order.delivery;
  if (!d || order.status === "PLACED") return null;
  const own = d.by === "OWN_DRIVER";
  const name = d.person ?? t("board.courier.someone");
  const rise = d.price_rise_cents;
  const words = rise ? `${t("couriers.board.rise", { amount: formatCents(rise, locale) })}${manager ? "" : ` ${t("couriers.board.manager")}`}` : own ? t(`driver.board.step.${d.step}`, { name }) : d.can_assign ? t("driver.board.noCourier") : t(`board.courier.${d.step}`, { name });
  const eta = d.eta ? t(d.step === "ASSIGNED" ? "board.courier.here" : "board.courier.there", { time: formatClock(new Date(d.eta), locale, timeZone) }) : null;
  return (
    <div className="flex flex-col gap-1.5 text-[15px]">
      <p className="flex items-start gap-2 text-ink"><Icon icon={DeliveryIcon} size={18} className="mt-0.5 shrink-0 text-ink-subtle" /><span className="min-w-0 break-words">{words}{eta ? <span className="m-tnum text-ink-muted"> {eta}</span> : null}</span></p>
      {d.own_bill ? (
        <p className="pl-[26px] text-sm text-ink-muted">
          {t("couriers.bill.board", { company: t(`couriers.company.${d.own_bill.company}`) })}{d.own_bill.extra_cents > 0 ? ` ${t("couriers.bill.extra", { amount: formatCents(d.own_bill.extra_cents, locale) })}` : null}
        </p>
      ) : null}
      {d.problems.map((p) => (
        <p key={p} role="alert" className="flex items-start gap-2 font-medium text-ink"><Icon icon={AlertIcon} size={18} className="mt-0.5 shrink-0 text-warning" />{t(`driver.board.problem.${p}`)}</p>
      ))}
    </div>
  );
}

/** Assigning leads only when the food is ready and nobody has it: before that, "Ready" is the kitchen's next step. */
export function AssignButton({ order, busy, onOpen }: Omit<CardActionsProps, "onRun">) {
  const t = useT();
  const d = order.delivery;
  if (!d?.can_assign) return null;
  const waiting = d.step === "WAITING";
  const lead = waiting && order.status === "READY";
  return (
    <Button variant={lead ? "primary" : "secondary"} size={lead ? "lg" : "md"} className={lead ? "w-full" : "flex-1"} disabled={busy} onClick={() => onOpen("driver")}>
      {t(waiting ? "driver.board.assign" : "driver.board.change")}
    </Button>
  );
}

/** The courier's price rose above $1.00 and the restaurant pays it: only a manager says yes (M11 §4.6). */
export function BookAnywayButton({ order, busy, onOpen }: Omit<CardActionsProps, "onRun">) {
  const t = useT();
  const locale = useLocale();
  const rise = order.delivery?.price_rise_cents;
  if (!rise) return null;
  return <Button className="flex-1" disabled={busy} onClick={() => onOpen("bookCourier")}>{t("couriers.board.book", { amount: formatCents(rise, locale) })}</Button>;
}

export function CloseDeliveryButton({ order, busy, onOpen }: Omit<CardActionsProps, "onRun">) {
  const t = useT();
  if (order.delivery?.by !== "OWN_DRIVER" || order.status !== "OUT_FOR_DELIVERY") return null;
  return <Button className="w-full" disabled={busy} onClick={() => onOpen("closeDelivery")}>{t("driver.board.close")}</Button>;
}
