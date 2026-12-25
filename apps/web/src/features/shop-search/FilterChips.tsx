// The filters as one row of chips (the design's .chips): only what the search can really filter by. Offers the way the
// customer chose in the top bar, a price ceiling, and dietary needs. Every change applies at once. The sort switch sits
// in the title row. The design's "Open now" and "Ready in 15 min" chips are left out: the search has no such filter.
"use client";
import { useT } from "@maple/i18n";
import { Icon, Tick02Icon } from "@maple/ui";
import type { ReactNode } from "react";
import { DIETS, type Diet, type Filters } from "./filters.ts";
import type { CardMode } from "./storeCardModel.ts";

function Chip({ on, onClick, children }: { readonly on: boolean; readonly onClick: () => void; readonly children: ReactNode }) {
  return (
    <button type="button" className={on ? "chip press on" : "chip press"} aria-pressed={on} onClick={onClick}>
      <Icon icon={Tick02Icon} className="i s ck" />{children}
    </button>
  );
}

interface ChipsProps {
  readonly filters: Filters;
  /** Pickup or delivery, as chosen in the top bar: the first chip keeps only restaurants that offer it. */
  readonly mode: CardMode;
  readonly onChange: (next: Filters) => void;
  /** Set when there is something to clear. */
  readonly onClear: (() => void) | null;
}

export function FilterChips({ filters, mode, onChange, onClear }: ChipsProps) {
  const t = useT();
  const only = filters.mode !== "EITHER";
  const toggled = (d: Diet) => (filters.diets.includes(d) ? filters.diets.filter((x) => x !== d) : [...filters.diets, d]);
  return (
    <div className="sr-chips rise" role="group" aria-label={t("find.filters.label")}>
      <Chip on={only} onClick={() => onChange({ ...filters, mode: only ? "EITHER" : mode })}>{t(mode === "PICKUP" ? "find.filters.pickup" : "find.filters.delivery")}</Chip>
      <span className="sr-sep" aria-hidden="true" />
      {[1, 2, 3].map((n) => (
        <Chip key={n} on={filters.maxPrice === n} onClick={() => onChange({ ...filters, maxPrice: filters.maxPrice === n ? null : n })}>{t("shop.search.priceUpTo", { level: "$".repeat(n) })}</Chip>
      ))}
      <span className="sr-sep" aria-hidden="true" />
      {DIETS.map((d) => <Chip key={d} on={filters.diets.includes(d)} onClick={() => onChange({ ...filters, diets: toggled(d) })}>{t(`menu.dietary.${d}`)}</Chip>)}
      {onClear ? <button type="button" className="chip press sr-clear" onClick={onClear}>{t("shop.search.clear")}</button> : null}
    </div>
  );
}

/** Best match (the server's ranking) or nearest first: the kit's two-choice switch. */
export function SortSwitch({ filters, onChange }: Pick<ChipsProps, "filters" | "onChange">) {
  const t = useT();
  const nearest = filters.sort === "NEAREST";
  const best: Filters = { query: filters.query, mode: filters.mode, maxPrice: filters.maxPrice, diets: filters.diets };
  return (
    <div className="seg sr-sort" role="group" aria-label={t("find.sort.label")}>
      <span className="seg-thumb" style={{ transform: `translateX(${nearest ? "100%" : "0%"})` }} />
      <button type="button" className={nearest ? "seg-b" : "seg-b on"} aria-pressed={!nearest} onClick={() => onChange(best)}>{t("find.sort.best")}</button>
      <button type="button" className={nearest ? "seg-b on" : "seg-b"} aria-pressed={nearest} onClick={() => onChange({ ...best, sort: "NEAREST" })}>{t("find.sort.nearest")}</button>
    </div>
  );
}
