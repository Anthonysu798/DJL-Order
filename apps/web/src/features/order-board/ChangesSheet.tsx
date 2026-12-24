// Accept with changes (specs/08 §4.3, MRC-006/007): step lines down, see the server's new total, pick a prep time,
// confirm. Confirm waits for a fresh, allowed preview; if the server still says CHANGES_TOO_LARGE the sheet says so.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, ChoiceChips, Sheet } from "@maple/ui";
import { useMemo, useState } from "react";
import { ChangesLines, ChangesPreviewPanel } from "./ChangesParts.tsx";
import { PREP_CHOICES, type PrepMinutes } from "./boardModel.ts";
import { changesVerdict, removalList, stepRemoval, type Removal, type Removals } from "./changesModel.ts";
import { useChangesPreview } from "./useChangesPreview.ts";

export interface ChangesSheetProps {
  readonly order: BoardOrder;
  readonly initialPrep: PrepMinutes;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onRejectInstead: () => void;
  /** Resolves "tooLarge" when the server refuses with CHANGES_TOO_LARGE (the 50% cap is decided there, 04 §6). */
  readonly onConfirm: (prep: PrepMinutes, removals: readonly Removal[]) => Promise<"tooLarge" | "done">;
}

export function ChangesSheet({ order, initialPrep, busy, onClose, onRejectInstead, onConfirm }: ChangesSheetProps) {
  const t = useT();
  const [removals, setRemovals] = useState<Removals>({});
  const [prep, setPrep] = useState<PrepMinutes>(initialPrep);
  const list = useMemo(() => removalList(order, removals), [order, removals]);
  const preview = useChangesPreview(order.order_id, list);
  const [capHitFor, setCapHitFor] = useState<string | null>(null);
  const wire = JSON.stringify(list);
  const state = capHitFor === wire && preview.state.kind === "ready" ? { kind: "ready" as const, preview: { ...preview.state.preview, allowed: false } } : preview.state;
  const canConfirm = changesVerdict(state) === "ok";
  const choices = PREP_CHOICES.map((m) => ({ value: String(m), label: t("board.accept.minutes", { minutes: m }) }));
  return (
    <Sheet busy={busy} open onOpenChange={(o) => !o && onClose()} title={t("board.changes.title", { code: order.short_code })} description={t("board.changes.hint")}
      closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" size="lg" busy={busy} disabled={!canConfirm} onClick={() => void onConfirm(prep, list).then((r) => { if (r === "tooLarge") setCapHitFor(wire); })}>{t("board.changes.confirm")}</Button>
      </>}>
      <div className="flex flex-col gap-5">
        <ChangesLines items={order.items} removals={removals} disabled={busy} onStep={(it, d) => setRemovals((r) => stepRemoval(r, it, d))} />
        <ChangesPreviewPanel state={state} onRetry={preview.retry} onRejectInstead={onRejectInstead} />
        <ChoiceChips label={t("board.accept.prepLabel")} choices={choices} value={String(prep)}
          onChange={(v) => { const m = PREP_CHOICES.find((c) => String(c) === v); if (m) setPrep(m); }} />
      </div>
    </Sheet>
  );
}
