// How the order reaches the customer, and a note for the whole order.
"use client";
import type { CartOperation, CartView } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, cx } from "@maple/ui";
import { useId, useState } from "react";
import type { Mode } from "../cart-memory/index.ts";

const NOTE_MAX = 200;
type Edit = (op: CartOperation) => void;

export function ModePicker({ modes, value, busy, onEdit }: { readonly modes: readonly Mode[]; readonly value: Mode; readonly busy: boolean; readonly onEdit: Edit }) {
  const t = useT();
  const offered = modes.length > 0 ? modes : [value];
  return (
    <fieldset disabled={busy} className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-ink">{t("shop.cart.mode")}</legend>
      <div className="flex flex-wrap gap-2">
        {offered.map((m) => (
          <label key={m} className={cx("flex min-h-12 min-w-36 flex-1 cursor-pointer items-center justify-center rounded-sm border px-4 text-[15px] text-ink transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
            m === value ? "border-accent font-medium shadow-[inset_0_0_0_1px_var(--m-accent)]" : "border-line-strong hover:border-ink-subtle")}>
            <input type="radio" name="mode" className="sr-only" checked={m === value} onChange={() => onEdit({ op: "set_fulfillment", fulfillment: m })} />
            {t(m === "PICKUP" ? "shop.store.pickup" : "shop.store.delivery")}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function KitchenNote({ cart, busy, onEdit }: { readonly cart: CartView; readonly busy: boolean; readonly onEdit: Edit }) {
  const t = useT();
  const id = useId();
  const saved = cart.kitchen_note ?? "";
  const [note, setNote] = useState(saved);
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) { setSeen(saved); setNote(saved); } // the server cleaned the text, or another tab changed it
  const next = note.trim();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">{t("shop.cart.kitchenNote")}</label>
      <textarea id={id} rows={2} maxLength={NOTE_MAX} value={note} aria-describedby={`${id}-hint`} onChange={(e) => setNote(e.target.value)}
        className="rounded-sm border border-field bg-surface px-3 py-2.5 text-[15px] text-ink hover:border-line-strong focus-visible:border-accent" />
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p id={`${id}-hint`} className="text-sm text-ink-subtle">{t("shop.cart.kitchenNoteHint")}</p>
        {next !== saved ? <Button size="sm" className="min-h-11 shrink-0" disabled={busy} onClick={() => onEdit({ op: "set_kitchen_note", note: next || null })}>{t("shop.cart.saveNote")}</Button> : null}
      </div>
    </div>
  );
}
