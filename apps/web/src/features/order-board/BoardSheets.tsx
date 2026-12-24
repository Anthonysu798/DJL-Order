// The one open sheet on the board. It acts on the copy of the order staff saw when they opened it, so if another
// screen got there first the server answers 409 ORDER_CHANGED and the card is replaced (specs/08 §10). The sheet
// closes once the server settles the action: done, changed elsewhere, gone or refused.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { MerchantRefundSheet } from "../refunds/index.ts";
import { AcceptSheet } from "./AcceptSheet.tsx";
import type { BoardAction } from "./boardApi.ts";
import type { PrepMinutes } from "./boardModel.ts";
import { CancelSheet } from "./CancelSheet.tsx";
import type { SheetKind } from "./CardActions.tsx";
import { ChangesSheet } from "./ChangesSheet.tsx";
import { BookCourierSheet, CloseDeliverySheet, DriverSheet } from "./DeliverySheets.tsx";
import { PickupDialog } from "./PickupDialog.tsx";
import { PrepSheet } from "./PrepSheet.tsx";
import { RejectSheet } from "./RejectSheet.tsx";
import type { ActionResult } from "./useBoardActions.ts";

export interface OpenSheet { readonly kind: SheetKind; readonly order: BoardOrder }

export interface BoardSheetsProps {
  readonly open: OpenSheet | null;
  readonly busyId: string | null;
  readonly nowMs: number;
  readonly timeZone: string;
  readonly initialPrep: PrepMinutes;
  readonly canOverride: boolean;
  readonly run: (order: BoardOrder, action: BoardAction) => Promise<ActionResult>;
  readonly onOpen: (next: OpenSheet | null) => void;
  /** Something changed outside `run`: a pickup code matched, or money was refunded. */
  readonly onVerified: () => void;
}

/** Keep the sheet open only when retrying makes sense (network trouble, a generic failure, the changes cap). */
const keepOpen = (r: ActionResult) => !r.ok && (r.outcome.kind === "offline" || r.outcome.kind === "failed" || r.outcome.kind === "tooLarge");

export function BoardSheets({ open, busyId, nowMs, timeZone, initialPrep, canOverride, run, onOpen, onVerified }: BoardSheetsProps) {
  if (!open) return null;
  const order = open.order;
  const busy = busyId === order.order_id;
  const close = () => onOpen(null);
  const act = async (action: BoardAction) => {
    const r = await run(order, action);
    if (!keepOpen(r)) close();
    return r;
  };
  switch (open.kind) {
    case "accept":
      return <AcceptSheet order={order} initialPrep={initialPrep} busy={busy} onClose={close} onConfirm={(prep) => void act({ kind: "accept", prep_minutes: prep })} />;
    case "changes":
      return (
        <ChangesSheet order={order} initialPrep={initialPrep} busy={busy} onClose={close} onRejectInstead={() => onOpen({ kind: "reject", order })}
          onConfirm={async (prep, removals) => {
            const r = await act({ kind: "accept-with-changes", prep_minutes: prep, removals });
            return !r.ok && r.outcome.kind === "tooLarge" ? "tooLarge" : "done";
          }} />
      );
    case "reject":
      return <RejectSheet order={order} busy={busy} onClose={close} onConfirm={(reason, detail) => void act({ kind: "reject", reason, ...(detail ? { detail } : {}) })} />;
    case "prep":
      return <PrepSheet order={order} busy={busy} onClose={close} onConfirm={(add) => void act({ kind: "adjust-prep", add_minutes: add })} />;
    case "cancel":
      return <CancelSheet order={order} busy={busy} onClose={close} onConfirm={() => void act({ kind: "cancel-request", approve: true })} />;
    case "refund":
      return <MerchantRefundSheet orderId={order.order_id} code={order.short_code} timeZone={timeZone} onClose={close} onChanged={onVerified} />;
    case "driver":
      return <DriverSheet order={order} storeId={order.store_id} busy={busy} onClose={close} onConfirm={(id) => void act({ kind: "assign-driver", driver_id: id })} />;
    case "bookCourier":
      return <BookCourierSheet order={order} busy={busy} onClose={close} onConfirm={(rise) => void act({ kind: "book-courier", price_rise_cents: rise })} />;
    case "closeDelivery":
      return <CloseDeliverySheet order={order} busy={busy} onClose={close} onConfirm={(result) => void act({ kind: "delivery-result", result })} />;
    case "pickup":
      return (
        <PickupDialog order={order} nowMs={nowMs} timeZone={timeZone} canOverride={canOverride} busy={busy} onClose={close} onVerified={onVerified}
          onOverride={(reason) => void act({ kind: "handover-override", reason })} />
      );
  }
}
