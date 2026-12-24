// The buttons a card offers in its current state (specs/08 §4.3, §4.5). One primary per card, 56 px tall on the
// board; secondary steps sit beside it. Money-moving steps open a sheet first; one-tap steps run directly.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button } from "@maple/ui";
import type { BoardAction } from "./boardApi.ts";
import { MAX_PREP_ADJUSTMENTS } from "./boardModel.ts";
import { AssignButton, BookAnywayButton, CloseDeliveryButton } from "./DeliveryPart.tsx";

export type SheetKind = "accept" | "changes" | "reject" | "prep" | "pickup" | "cancel" | "refund" | "driver" | "bookCourier" | "closeDelivery";

export interface CardActionsProps {
  readonly order: BoardOrder;
  readonly busy: boolean;
  readonly onOpen: (kind: SheetKind) => void;
  readonly onRun: (action: BoardAction) => void;
  /** Manager or owner: may agree to a higher courier price. */
  readonly manager?: boolean;
}

export function CancelRequestActions({ busy, onOpen, onRun }: Omit<CardActionsProps, "order" | "manager">) {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="danger" disabled={busy} onClick={() => onOpen("cancel")}>{t("board.actions.approveCancel")}</Button>
      <Button variant="secondary" busy={busy} onClick={() => onRun({ kind: "cancel-request", approve: false })}>{t("board.actions.keepOrder")}</Button>
    </div>
  );
}

/** Refund and "can't make it" are a manager's to give (08 §2), so the board leaves the button out for staff. */
export function RefundButton({ order, busy, onOpen }: Omit<CardActionsProps, "onRun">) {
  const t = useT();
  if (order.status === "PLACED") return null;
  return <Button variant="ghost" flush="start" size="sm" className="w-fit" disabled={busy} onClick={() => onOpen("refund")}>{t("refund.openBoard")}</Button>;
}

export function CardActions({ order, busy, onOpen, onRun, manager = false }: CardActionsProps) {
  const t = useT();
  const primary = "min-w-36 flex-1";
  switch (order.status) {
    case "PLACED":
      return (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="lg" className={primary} disabled={busy} onClick={() => onOpen("accept")}>{t("board.actions.accept")}</Button>
          <div className="flex w-full gap-2">
            <Button className="min-w-0 flex-1 px-3" disabled={busy} onClick={() => onOpen("changes")}>{t("board.actions.acceptWithChanges")}</Button>
            <Button variant="danger" className="px-3" disabled={busy} onClick={() => onOpen("reject")}>{t("board.actions.reject")}</Button>
          </div>
        </div>
      );
    case "ACCEPTED":
    case "PREPARING":
      return (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="lg" className={primary} busy={busy} onClick={() => onRun({ kind: "ready" })}>{t("board.actions.markReady")}</Button>
          <div className="flex w-full gap-2">
            {order.status === "ACCEPTED" ? (
              <Button className="flex-1" disabled={busy} onClick={() => onRun({ kind: "preparing" })}>{t("board.actions.startPrep")}</Button>
            ) : null}
            <Button className="flex-1" disabled={busy || order.prep_adjustments >= MAX_PREP_ADJUSTMENTS} onClick={() => onOpen("prep")}>
              {t("board.actions.addTime")}
            </Button>
          </div>
          <AssignButton order={order} busy={busy} onOpen={onOpen} />
          {manager ? <BookAnywayButton order={order} busy={busy} onOpen={onOpen} /> : null}
        </div>
      );
    case "READY":
      if (order.fulfillment_type === "PICKUP") {
        return <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => onOpen("pickup")}>{t("board.actions.verifyCode")}</Button>;
      }
      return <div className="flex flex-wrap gap-2"><AssignButton order={order} busy={busy} onOpen={onOpen} />{manager ? <BookAnywayButton order={order} busy={busy} onOpen={onOpen} /> : null}</div>;
    case "OUT_FOR_DELIVERY":
      return <CloseDeliveryButton order={order} busy={busy} onOpen={onOpen} />;
    default:
      return null;
  }
}
