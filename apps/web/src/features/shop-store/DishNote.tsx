// A note to the kitchen about this dish, 140 characters at most, with a count of what is used. A screen reader hears what
// is left when the field takes the focus, and again as the room runs out.
"use client";
import { useT } from "@maple/i18n";
import { useId } from "react";

export const NOTE_MAX = 140;
const LOW = 20;

export function DishNote({ value, onChange }: { readonly value: string; readonly onChange: (next: string) => void }) {
  const t = useT();
  const id = useId();
  const left = NOTE_MAX - value.length;
  const leftWords = t("shop.item.left", { count: left });
  return (
    <div className="field dish-grp">
      <label htmlFor={id}>{t("shop.item.instructions")}</label>
      <textarea id={id} rows={2} maxLength={NOTE_MAX} value={value} aria-describedby={`${id}-hint`} onChange={(e) => onChange(e.target.value)} />
      <div className="dish-note-f">
        <span id={`${id}-hint`} className="m">{t("shop.item.instructionsHint")}<span className="cx-sr"> {leftWords}</span></span>
        <span className={left <= LOW ? "dish-cnt low" : "dish-cnt"} aria-hidden="true">{t("dish.noteCount", { used: value.length, max: NOTE_MAX })}</span>
      </div>
      <span className="cx-sr" role="status">{left === LOW || left === LOW / 2 || left === 0 ? leftWords : ""}</span>
    </div>
  );
}
