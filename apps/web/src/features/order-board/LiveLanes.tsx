// The three live lanes (specs/08 §4.2): New → In kitchen → Ready. Side by side from 1024 px (landscape tablet),
// stacked with New first below that, so the next thing to act on is always on top.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Count, EmptyState, KitchenIcon, Skeleton } from "@maple/ui";
import { BoardCard } from "./BoardCard.tsx";
import type { BoardAction } from "./boardApi.ts";
import { byLane, LANES, type BoardStores } from "./boardModel.ts";
import type { PendingAction } from "./pendingModel.ts";
import type { SheetKind } from "./CardActions.tsx";

export interface LiveLanesProps {
  readonly orders: readonly BoardOrder[];
  readonly nowMs: number;
  readonly stores: BoardStores;
  /** Name the store on each card: more than one is on the board. */
  readonly showStore: boolean;
  readonly busyId: string | null;
  readonly pending: ReadonlyMap<string, PendingAction>;
  readonly pulse: ReadonlySet<string>;
  readonly onOpen: (order: BoardOrder, kind: SheetKind) => void;
  readonly onRun: (order: BoardOrder, action: BoardAction) => void;
}

export function LanesSkeleton() {
  return (
    <div className="grid gap-6 md:grid-cols-3" aria-busy>
      {LANES.map((l) => <div key={l} className="flex flex-col gap-3"><Skeleton className="h-7 w-32" /><Skeleton className="h-64 w-full rounded-md" /></div>)}
    </div>
  );
}

export function LiveLanes({ orders, nowMs, stores, showStore, busyId, pending, pulse, onOpen, onRun }: LiveLanesProps) {
  const t = useT();
  const lanes = byLane(orders);
  if (orders.length === 0) {
    return (
      <div className="m-card px-6">
        <EmptyState icon={KitchenIcon} title={t("board.empty.title")} body={t("board.empty.body")} />
      </div>
    );
  }
  return (
    <div className="grid items-start gap-4 md:grid-cols-3" aria-label={t("board.lanes.label")} role="region">
      {LANES.map((lane) => (
        <section key={lane} aria-labelledby={`lane-${lane}`} className="flex min-w-0 flex-col gap-3 rounded-lg bg-[color-mix(in_srgb,var(--m-ink)_4%,transparent)] p-3">
          <h2 id={`lane-${lane}`} className="flex min-h-9 items-center gap-2 px-2 font-display text-xl font-medium text-ink">
            {t(`board.lanes.${lane}`)}
            <Count value={lanes[lane].length} tone={lane === "new" && lanes[lane].length ? "accent" : "plain"} />
            <span className="sr-only">({lanes[lane].length})</span>
          </h2>
          {lanes[lane].length === 0 ? (
            <p className="m-hatch rounded-md border border-dashed border-line-strong px-4 py-8 text-center text-[15px] text-balance text-ink-muted">{t(`board.laneEmpty.${lane}`)}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1">
              {lanes[lane].map((o) => {
                const at = stores.get(o.store_id);
                return <BoardCard key={o.order_id} order={o} nowMs={nowMs} timeZone={at?.timezone ?? "America/Toronto"} storeName={showStore ? at?.name : undefined} busy={busyId === o.order_id} pulse={pulse.has(o.order_id)} unsent={pending.get(o.order_id)?.action.kind}
                  onOpen={(kind) => onOpen(o, kind)} onRun={(action) => onRun(o, action)} mayRefund={at !== undefined && at.role !== "STAFF"} />;
              })}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
