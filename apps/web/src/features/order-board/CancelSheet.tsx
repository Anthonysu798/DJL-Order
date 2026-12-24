// The customer asked to cancel after acceptance (EC-163). Approving refunds them in full, so it is confirmed in a
// sheet whose button repeats the action and the code (08 §11); "Keep order" runs from the card without a sheet.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Sheet } from "@maple/ui";

export interface CancelSheetProps {
  readonly order: BoardOrder;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}

export function CancelSheet({ order, busy, onClose, onConfirm }: CancelSheetProps) {
  const t = useT();
  return (
    <Sheet busy={busy} open side="center" tone="danger" onOpenChange={(o) => !o && onClose()} title={t("board.cancel.title", { code: order.short_code })}
      description={t("board.cancel.body")} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("board.actions.keepOrder")}</Button>
        <Button variant="danger" size="lg" busy={busy} onClick={onConfirm}>{t("board.cancel.confirm", { code: order.short_code })}</Button>
      </>}>
      <p className="text-[15px] text-ink-muted">{t("board.card.cancelRequested")}</p>
    </Sheet>
  );
}
