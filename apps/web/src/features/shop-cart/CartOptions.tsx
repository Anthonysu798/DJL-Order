// How the order reaches the customer, and a note for the whole order.
"use client";
import type { CartOperation, CartView } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, ChoiceSegments, SwitchRow } from "@maple/ui";
import { useId, useState } from "react";
import type { Mode } from "../cart-memory/index.ts";

const NOTE_MAX = 200;
type Edit = (op: CartOperation) => void;

export function ModePicker({ modes, value, busy, onEdit }: { readonly modes: readonly Mode[]; readonly value: Mode; readonly busy: boolean; readonly onEdit: Edit }) {
  const t = useT();
  const offered = modes.length > 0 ? modes : [value];
  const name = (m: Mode) => t(m === "PICKUP" ? "shop.store.pickup" : "shop.store.delivery");
  return (
    <div>
      <p aria-hidden className="mb-2 text-sm font-medium text-ink">{t("shop.cart.mode")}</p>
      <ChoiceSegments label={t("shop.cart.mode")} rows={offered.map((m) => ({ value: m, label: name(m) }))} value={value} disabled={busy} onChange={(m) => onEdit({ op: "set_fulfillment", fulfillment: m })} />
    </div>
  );
}

/** Off until somebody asks (S7). Its own small call: it changes neither the price nor the cart's revision. */
export function Cutlery({ on, busy, onChange }: { readonly on: boolean; readonly busy: boolean; readonly onChange: (on: boolean) => void }) {
  const t = useT();
  return <SwitchRow label={t("shop.cart.cutlery")} hint={t("shop.cart.cutleryHint")} checked={on} disabled={busy} onChange={onChange} />;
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
        className="rounded-sm border border-field bg-surface px-3 py-2.5 text-base text-ink hover:border-ink-subtle" />
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p id={`${id}-hint`} className="text-sm text-ink-subtle">{t("shop.cart.kitchenNoteHint")}</p>
        {next !== saved ? <Button size="sm" shape="key" className="min-h-11 shrink-0" disabled={busy} onClick={() => onEdit({ op: "set_kitchen_note", note: next || null })}>{t("shop.cart.saveNote")}</Button> : null}
      </div>
    </div>
  );
}
