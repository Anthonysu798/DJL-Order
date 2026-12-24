// Add prep time after accepting (specs/08 §4.5): +5 / +10 / +15 min, at most twice per order; the customer is told
// the new ready time. The count comes from the server (`prep_adjustments`), so two tablets can't exceed it.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, ChoiceChips, Sheet } from "@maple/ui";
import { useState } from "react";
import { ADD_MINUTES, MAX_PREP_ADJUSTMENTS, type AddMinutes } from "./boardModel.ts";

export interface PrepSheetProps {
  readonly order: BoardOrder;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (minutes: AddMinutes) => void;
}

export function PrepSheet({ order, busy, onClose, onConfirm }: PrepSheetProps) {
  const t = useT();
  const [add, setAdd] = useState<AddMinutes | null>(null);
  const left = Math.max(0, MAX_PREP_ADJUSTMENTS - order.prep_adjustments);
  const choices = ADD_MINUTES.map((m) => ({ value: String(m), label: t("board.prep.add", { minutes: m }) }));
  return (
    <Sheet busy={busy} open onOpenChange={(o) => !o && onClose()} title={t("board.prep.title", { code: order.short_code })} description={t("board.prep.hint")}
      closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" size="lg" busy={busy} disabled={add === null || left === 0} onClick={() => add && onConfirm(add)}>
          {add ? t("board.prep.add", { minutes: add }) : t("board.actions.addTime")}
        </Button>
      </>}>
      {left === 0 ? <Banner tone="warning">{t("board.prep.limit")}</Banner> : (
        <div className="flex flex-col gap-3">
          <ChoiceChips label={t("board.actions.addTime")} choices={choices} value={add ? String(add) : null}
            onChange={(v) => { const m = ADD_MINUTES.find((c) => String(c) === v); if (m) setAdd(m); }} />
          <p className="text-sm text-ink-subtle">{t("board.prep.left", { count: left })}</p>
        </div>
      )}
    </Sheet>
  );
}
