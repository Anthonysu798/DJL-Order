// Done today / Missed (specs/08 §4.2 drawers, §4.4): a quiet list, newest first. Ended orders keep their end state
// in words ("nothing disappears, it cancels"); missed ones say the customer wasn't charged.
"use client";
import type { BoardOrder, BoardStore } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { Banner, Button, CheckCircleIcon, CodeDisplay, EmptyState, Skeleton, StatusChip, type Tone } from "@maple/ui";
import { ChannelLabel, StoreBadge } from "./BoardCard.tsx";
import { MapleMessages } from "./MapleMessages.tsx";
import { storesById } from "./boardModel.ts";
import type { HistoryState, HistoryView } from "./useHistory.ts";

const TONE: Partial<Record<BoardOrder["status"], Tone>> = {
  COMPLETED: "success", DELIVERED: "success", EXPIRED: "danger", REJECTED: "danger", CANCELED: "danger", DELIVERY_FAILED: "danger",
};

const CHARGED: ReadonlySet<BoardOrder["status"]> = new Set(["COMPLETED", "DELIVERED", "DELIVERY_FAILED"]);

function Row({ order, at, showStore, onRefund }: { readonly order: BoardOrder; readonly at: BoardStore | undefined; readonly showStore: boolean; readonly onRefund: (order: BoardOrder) => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3">
      <CodeDisplay code={order.short_code} size="sm" className="w-24 text-base" />
      <span className="min-w-0 flex-1 truncate text-[15px] text-ink" title={order.customer_label}>{order.customer_label}</span>
      {showStore && at ? <StoreBadge name={at.name} /> : null}
      <ChannelLabel channel={order.channel} />
      <span className="m-tnum text-sm text-ink-subtle">{formatClock(new Date(order.placed_at), locale, at?.timezone ?? "America/Toronto")}</span>
      <span className="m-tnum w-20 text-right text-[15px] text-ink">{formatCents(order.total_cents, locale)}</span>
      <StatusChip tone={TONE[order.status] ?? "neutral"}>{t(`board.status.${order.status}`)}</StatusChip>
      <MapleMessages order={order} timeZone={at?.timezone ?? "America/Toronto"} />
      {at && at.role !== "STAFF" && CHARGED.has(order.status) ? <Button size="sm" onClick={() => onRefund(order)}>{t("refund.open")}<span className="sr-only"> {order.short_code}</span></Button> : null}
    </li>
  );
}

export interface HistoryListProps { readonly view: HistoryView; readonly state: HistoryState; readonly showStore: boolean; readonly onRetry: () => void; readonly onRefund: (order: BoardOrder) => void }

export function HistoryList({ view, state, showStore, onRetry, onRefund }: HistoryListProps) {
  const t = useT();
  if (state.kind === "loading") {
    return <div className="flex flex-col gap-2" aria-busy>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>;
  }
  if (state.kind === "error") {
    return <EmptyState title={t("board.error.title")} body={t("board.error.body")} action={<Button onClick={onRetry}>{t("common.actions.retry")}</Button>} />;
  }
  const orders = state.data.orders;
  const stores = storesById(state.data.stores);
  return (
    <div className="flex flex-col gap-3">
      {view === "missed" && orders.length > 0 ? <Banner tone="info">{t("board.summary.missedNote")}</Banner> : null}
      {orders.length === 0 ? (
        <div className="border-t border-line">
          <EmptyState compact icon={CheckCircleIcon} title={t(view === "missed" ? "board.history.missedEmpty" : "board.history.todayEmpty")} />
        </div>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {orders.map((o) => <Row key={o.order_id} order={o} at={stores.get(o.store_id)} showStore={showStore} onRefund={onRefund} />)}
        </ul>
      )}
    </div>
  );
}
