// Pieces of the Accept-with-changes sheet: per-line steppers and the server-priced preview (specs/08 §4.3,
// MRC-006/007). Amounts are the server's cents, formatted only. Over the 50% cap the sheet suggests Reject.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AddIcon, Banner, Button, Icon, RemoveIcon } from "@maple/ui";
import { changesVerdict, type PreviewState, type Removals } from "./changesModel.ts";

type Item = BoardOrder["items"][number];

const stepper = "grid size-14 place-items-center rounded-sm border border-line bg-surface font-display text-2xl leading-none text-ink transition-colors hover:border-line-strong disabled:opacity-40";

export function ChangesLines({ items, removals, onStep, disabled }: {
  readonly items: readonly Item[]; readonly removals: Removals; readonly onStep: (item: Item, delta: 1 | -1) => void; readonly disabled?: boolean;
}) {
  const t = useT();
  return (
    <ul className="flex flex-col divide-y divide-line">
      {items.map((it) => {
        const removed = removals[it.order_item_id] ?? 0;
        const kept = it.quantity - removed;
        return (
          <li key={it.order_item_id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className={kept === 0 ? "break-words text-ink-subtle line-through" : "break-words text-ink"}>{it.name}</p>
              {it.options.length ? <p className="text-sm break-words text-ink-subtle">{it.options.join(" · ")}</p> : null}
            </div>
            <button type="button" className={stepper} disabled={disabled || kept === 0} aria-label={t("board.changes.remove", { name: it.name })}
              onClick={() => onStep(it, 1)}><Icon icon={RemoveIcon} /></button>
            <span className="m-tnum w-20 text-center text-[15px] text-ink" aria-live="polite">{t("board.changes.keep", { count: kept })}</span>
            <button type="button" className={stepper} disabled={disabled || removed === 0} aria-label={t("board.changes.restore", { name: it.name })}
              onClick={() => onStep(it, -1)}><Icon icon={AddIcon} /></button>
          </li>
        );
      })}
    </ul>
  );
}

export function ChangesPreviewPanel({ state, onRetry, onRejectInstead }: {
  readonly state: PreviewState; readonly onRetry: () => void; readonly onRejectInstead: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const verdict = changesVerdict(state);
  if (verdict === "pick") return <p className="text-sm text-ink-subtle">{t("board.changes.none")}</p>;
  if (verdict === "wait") return <p role="status" className="text-sm text-ink-muted">{t("board.changes.checking")}</p>;
  if (verdict === "error") {
    return <Banner tone="danger" action={<Button size="sm" onClick={onRetry}>{t("common.actions.retry")}</Button>}>{t("board.changes.previewFailed")}</Banner>;
  }
  if (verdict === "tooLarge") {
    return <Banner tone="danger" action={<Button size="sm" variant="danger" onClick={onRejectInstead}>{t("board.changes.rejectInstead")}</Button>}>{t("board.changes.tooLarge")}</Banner>;
  }
  if (state.kind !== "ready") return null;
  return (
    <div role="status"><dl className="m-tnum grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-sm border border-line bg-sunken px-4 py-3">
      <dt className="text-[15px] text-ink">{t("board.changes.newTotal")}</dt>
      <dd className="text-right font-display text-xl font-semibold text-ink">{formatCents(state.preview.new_total_cents, locale)}</dd>
      <dt className="text-sm text-ink-muted">{t("board.changes.reduction")}</dt>
      <dd className="text-right text-sm text-ink-muted">{formatCents(-state.preview.reduction_cents, locale, { signed: true })}</dd>
    </dl></div>
  );
}
