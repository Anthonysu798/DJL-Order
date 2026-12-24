// Accept → choose the prep time → confirm (specs/08 §4.3, MRC-004). The chip matching store default + busy extra is
// pre-selected; the confirm button repeats the choice so nobody accepts with a time they didn't see.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, ChoiceChips, Sheet } from "@maple/ui";
import { useState } from "react";
import { PREP_CHOICES, type PrepMinutes } from "./boardModel.ts";

export interface AcceptSheetProps {
  readonly order: BoardOrder;
  readonly initialPrep: PrepMinutes;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (prep: PrepMinutes) => void;
}

export function AcceptSheet({ order, initialPrep, busy, onClose, onConfirm }: AcceptSheetProps) {
  const t = useT();
  const [prep, setPrep] = useState<PrepMinutes>(initialPrep);
  const choices = PREP_CHOICES.map((m) => ({ value: String(m), label: t("board.accept.minutes", { minutes: m }) }));
  return (
    <Sheet busy={busy} open onOpenChange={(o) => !o && onClose()} title={t("board.accept.title", { code: order.short_code })} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" size="lg" busy={busy} onClick={() => onConfirm(prep)}>{t("board.accept.confirm", { minutes: prep })}</Button>
      </>}>
      <ChoiceChips label={t("board.accept.prepLabel")} choices={choices} value={String(prep)}
        onChange={(v) => { const m = PREP_CHOICES.find((c) => String(c) === v); if (m) setPrep(m); }} />
    </Sheet>
  );
}
