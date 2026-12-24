// One live order on the board (docs/DESIGN.md "Order ticket"): code first, who and how, the route strip, what to
// make, then the time left and the next step. Only the pickup name (first name + last initial) is shown (08 §4.8).
"use client";
import type { BoardOrder } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { AlertIcon, CodeDisplay, cn, Icon, OfflineIcon, RouteStrip, StatusChip, StoreIcon } from "@maple/ui";
import { useId } from "react";
import type { BoardAction } from "./boardApi.ts";
import { CancelRequestActions, CardActions, RefundButton, type SheetKind } from "./CardActions.tsx";
import { CardItems } from "./CardItems.tsx";
import { Countdown } from "./Countdown.tsx";
import { DeliveryLine } from "./DeliveryPart.tsx";
import { PrintTicket } from "./KitchenTicket.tsx";
import { MapleMessages } from "./MapleMessages.tsx";
import { acceptCountdown } from "./boardModel.ts";
import { queueableKind } from "./pendingModel.ts";

const STOPS = { PICKUP: ["new", "preparing", "ready", "pickedUp"], DELIVERY: ["new", "preparing", "ready", "onTheWay", "delivered"] } as const;
const STOP_OF: Partial<Record<BoardOrder["status"], string>> = { PLACED: "new", ACCEPTED: "preparing", PREPARING: "preparing", READY: "ready", OUT_FOR_DELIVERY: "onTheWay" };

export interface BoardCardProps {
  readonly order: BoardOrder;
  readonly nowMs: number;
  readonly timeZone: string;
  readonly busy: boolean;
  readonly pulse: boolean;
  readonly onOpen: (kind: SheetKind) => void;
  readonly onRun: (action: BoardAction) => void;
  /** A tap made offline that DJL Order has not received yet (MRC-012). */
  readonly unsent?: BoardAction["kind"] | undefined;
  /** On the all-stores board: whose order this is. */
  readonly storeName?: string | undefined;
  /** Managers and owners on a real order; never in practice. */
  readonly mayRefund?: boolean;
}

export function ChannelLabel({ channel }: { readonly channel: BoardOrder["channel"] }) {
  const t = useT();
  const name = t(`board.channel.${channel}`);
  return <span className="text-ink-subtle" title={t("board.channel.label", { channel: name })}>{name}</span>;
}

export function StoreBadge({ name }: { readonly name: string }) {
  return <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-ink"><Icon icon={StoreIcon} size={15} className="shrink-0 text-ink-subtle" /><span className="truncate">{name}</span></span>;
}

export function BoardCard({ order, nowMs, timeZone, busy, pulse, onOpen, onRun, unsent, storeName, mayRefund = false }: BoardCardProps) {
  const t = useT();
  const locale = useLocale();
  const codeId = useId();
  const waiting = unsent ? queueableKind(unsent) : null;
  const line = order.fulfillment_type === "PICKUP" ? "pickup" : "delivery";
  const urgent = order.status === "PLACED" && acceptCountdown(order.accept_deadline_at, nowMs).urgent;
  const clock = (iso: string) => formatClock(new Date(iso), locale, timeZone);
  const stops = STOPS[order.fulfillment_type].map((key) => ({ key, label: t(`orders.route.${key}`) }));
  return (
    <article aria-labelledby={codeId} aria-busy={busy || undefined} className={cn("m-paper m-torn flex flex-col gap-4 px-4 pt-4 sm:px-5 sm:pt-5", order.status === "PLACED" && "m-beam", pulse || urgent ? "m-urgent" : "m-arrive")}>
      <header className="flex flex-col gap-2">
        {storeName ? <StoreBadge name={storeName} /> : null}
        <div className="flex items-start justify-between gap-3">
          <h3 id={codeId}><CodeDisplay code={order.short_code} /></h3>
          <div className="flex flex-wrap justify-end gap-x-3 gap-y-1">
            {order.test_order ? <span className="text-sm text-ink-subtle">{t("board.card.test")}</span> : null}
            {order.status !== "PLACED" ? <StatusChip tone={order.status === "READY" ? "success" : "accent"}>{t(`board.status.${order.status}`)}</StatusChip> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px]">
          <span className="max-w-[18ch] truncate text-ink" title={order.customer_label}>{order.customer_label}</span>
          <span aria-hidden className="text-ink-subtle">·</span>
          <span className="font-medium text-ink">{t(`orders.fulfillment.${line}`)}</span>
          <span aria-hidden className="text-ink-subtle">·</span>
          <ChannelLabel channel={order.channel} />
        </div>
        <p className="m-tnum text-sm text-ink-muted">
          {order.promised_ready_at ? t("board.card.readyBy", { time: clock(order.promised_ready_at) }) : t("board.card.placed", { time: clock(order.placed_at) })}
          {order.prep_adjustments > 0 ? <> · {t("board.card.adjusted", { count: order.prep_adjustments })}</> : null}
        </p>
      </header>
      {order.cancel_requested ? (
        <div className="flex flex-col gap-2 rounded-sm bg-warning-wash p-3">
          <p className="flex items-center gap-2 text-[15px] font-medium text-ink"><Icon icon={AlertIcon} className="shrink-0 text-warning" />{t("board.card.cancelRequested")}</p>
          <CancelRequestActions busy={busy} onOpen={onOpen} onRun={onRun} />
        </div>
      ) : null}
      <RouteStrip stops={stops} current={STOP_OF[order.status] ?? "new"} label={t("orders.route.label")} />
      <DeliveryLine order={order} timeZone={timeZone} manager={mayRefund} />
      <MapleMessages order={order} timeZone={timeZone} />
      <CardItems order={order} />
      <p className="m-tnum flex flex-wrap gap-x-3 text-sm text-ink-muted">
        <span>{t("orders.card.items", { count: order.item_count })}</span>
        <span>{t("board.card.total", { total: formatCents(order.total_cents, locale) })}</span>
      </p>
      {order.status === "PLACED" ? <Countdown deadline={order.accept_deadline_at} nowMs={nowMs} code={order.short_code} /> : null}
      {waiting ? <p role="status" className="flex items-center gap-2 text-[15px] font-medium text-ink"><Icon icon={OfflineIcon} className="shrink-0 text-ink-subtle" />{t("board.card.unsent", { action: t(`board.unsent.${waiting}`) })}</p>
        : <CardActions order={order} busy={busy} onOpen={onOpen} onRun={onRun} manager={mayRefund} />}
      {order.status === "PLACED" ? null : (
        <div className="-mb-2 flex flex-wrap gap-1">
          <PrintTicket order={order} timeZone={timeZone} />
          {waiting || order.cancel_requested || !mayRefund ? null : <RefundButton order={order} busy={busy} onOpen={onOpen} />}
        </div>
      )}
    </article>
  );
}
