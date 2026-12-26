// How the order reaches the customer, cutlery, and a note for the whole order, with the kit's controls.
"use client";
import type { CartOperation, CartView } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useId, useState } from "react";
import type { Mode } from "../cart-memory/index.ts";
import { KitSwitch } from "../shop-kit/index.ts";

const NOTE_MAX = 200;
type Edit = (op: CartOperation) => void;

/** The design's two-choice switch. Nothing where the restaurant offers one way only: there is no choice to make. */
export function ModePicker({ modes, value, busy, onPick }: { readonly modes: readonly Mode[]; readonly value: Mode; readonly busy: boolean; readonly onPick: (mode: Mode) => void }) {
  const t = useT();
  if (!modes.includes("PICKUP") || !modes.includes("DELIVERY")) return null;
  const pickup = value === "PICKUP";
  const pick = (m: Mode) => { if (!busy && m !== value) onPick(m); };
  return (
    <div className="seg" role="group" aria-label={t("shop.cart.mode")}>
      <span className="seg-thumb" style={{ transform: `translateX(${pickup ? "0%" : "100%"})` }} />
      <button type="button" className={pickup ? "seg-b on" : "seg-b"} aria-pressed={pickup} aria-disabled={busy || undefined} onClick={() => pick("PICKUP")}>{t("shop.store.pickup")}</button>
      <button type="button" className={pickup ? "seg-b" : "seg-b on"} aria-pressed={!pickup} aria-disabled={busy || undefined} onClick={() => pick("DELIVERY")}>{t("shop.store.delivery")}</button>
    </div>
  );
}

/** Off until somebody asks (S7). Its own small call: it changes neither the price nor the cart's revision. */
export function Cutlery({ on, busy, onChange }: { readonly on: boolean; readonly busy: boolean; readonly onChange: (on: boolean) => void }) {
  const t = useT();
  const id = useId();
  return (
    <div className="swr">
      <div className="bag-sw-tx"><b id={id}>{t("shop.cart.cutlery")}</b><span id={`${id}-hint`}>{t("shop.cart.cutleryHint")}</span></div>
      <KitSwitch checked={on} disabled={busy} labelledBy={id} aria-describedby={`${id}-hint`} onChange={onChange} />
    </div>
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
    <div className="field bag-knote">
      <label htmlFor={id}>{t("shop.cart.kitchenNote")}</label>
      <textarea id={id} rows={2} maxLength={NOTE_MAX} value={note} aria-describedby={`${id}-hint`} onChange={(e) => setNote(e.target.value)} />
      <div className="bag-knote-f">
        <p id={`${id}-hint`} className="hint">{t("shop.cart.kitchenNoteHint")}</p>
        {next !== saved ? <button type="button" className="btn w wb-sm press" disabled={busy} onClick={() => onEdit({ op: "set_kitchen_note", note: next || null })}>{t("shop.cart.saveNote")}</button> : null}
      </div>
    </div>
  );
}
