// Allergens with an explicit "Not sure" (null = UNKNOWN) vs "None of these" ([]) choice (CAT-010, 02 §6).
"use client";
import { ALLERGEN_VALUES, type MenuItemWire } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { cx } from "@maple/ui";
import { useState } from "react";

type Allergens = MenuItemWire["allergens"];
type Mode = "unknown" | "none" | "some";
/** "Contains…" without a tick is still "not sure": an empty list would tell customers there are none. */
const modeOf = (a: Allergens, picking: boolean): Mode => (a === null ? (picking ? "some" : "unknown") : a.length === 0 ? "none" : "some");

/** `legend`: for one option; a dish has its own words and explains why the answer matters. */
export function AllergenField({ value, onChange, legend }: { readonly value: Allergens; readonly onChange: (v: Allergens) => void; readonly legend?: string }) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  const mode = modeOf(value, picking);
  const choose = (m: Mode) => { setPicking(m === "some"); onChange(m === "none" ? [] : m === "some" && value && value.length > 0 ? value : null); };
  const toggle = (a: (typeof ALLERGEN_VALUES)[number]) => {
    const cur = value ?? [];
    const next = cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a];
    setPicking(true);
    onChange(next.length === 0 ? null : next);
  };
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="text-sm font-medium text-ink">{legend ?? t("menu.editor.allergens")}</legend>
      {legend ? null : <p className="-mt-1 text-sm text-ink-subtle">{t("menu.editor.allergensHint")}</p>}
      <div role="radiogroup" aria-label={legend ?? t("menu.editor.allergens")} className={cx("grid grid-cols-3 gap-1 rounded-sm bg-sunken p-1", legend && "max-sm:grid-cols-1")}>
        {(["unknown", "none", "some"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => choose(m)}
            className={cx("min-h-11 rounded-[5px] px-2 text-sm", mode === m ? "bg-surface font-semibold text-ink" : "text-ink-muted hover:text-ink")}>
            {t(m === "unknown" ? "menu.editor.allergensUnknown" : m === "none" ? "menu.editor.allergensNone" : "menu.editor.allergensSome")}
          </button>
        ))}
      </div>
      {mode === "some" && value === null ? <p role="status" className="text-sm text-ink">{t("menu.editor.allergensPick")}</p> : null}
      {mode === "some" ? (
        <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
          {ALLERGEN_VALUES.map((a) => (
            <label key={a} className="flex min-h-11 items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={value?.includes(a) ?? false} onChange={() => toggle(a)} className="size-4 accent-[var(--m-accent)]" />
              {t(`menu.allergen.${a}`)}
            </label>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}
