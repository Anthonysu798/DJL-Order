// Search words, pickup or delivery, price and dietary needs. Every change applies at once; the words apply on submit.
"use client";
import { useT } from "@maple/i18n";
import { Button, cx, Icon, SearchIcon, TickIcon } from "@maple/ui";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { DIETS, type Filters, type SearchMode } from "./filters.ts";

const chip = (on: boolean) => cx("inline-flex shrink-0 whitespace-nowrap m-press min-h-11 items-center gap-1.5 rounded-full border px-4 text-[15px]",
  on ? "border-ink bg-ink font-medium text-bg" : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink");

function Chip({ on, onClick, children, label }: { readonly on: boolean; readonly onClick: () => void; readonly children: ReactNode; readonly label?: string }) {
  return <button type="button" aria-pressed={on} aria-label={label} onClick={onClick} className={chip(on)}>{on ? <Icon icon={TickIcon} size={14} /> : null}{children}</button>;
}

const MODES: readonly (readonly [SearchMode, "either" | "pickup" | "delivery"])[] = [["EITHER", "either"], ["PICKUP", "pickup"], ["DELIVERY", "delivery"]];

export function FilterBar({ filters, onChange }: { readonly filters: Filters; readonly onChange: (next: Filters) => void }) {
  const t = useT();
  const id = useId();
  const [query, setQuery] = useState(filters.query);
  const [seen, setSeen] = useState(filters.query);
  if (seen !== filters.query) { setSeen(filters.query); setQuery(filters.query); } // back button or "clear filters"
  const submit = (e: FormEvent) => { e.preventDefault(); onChange({ ...filters, query: query.trim() }); };
  return (
    <div className="flex flex-col gap-4">
      <form role="search" onSubmit={submit} className="flex max-w-[640px] gap-2">
        <div className="relative min-w-0 flex-1">
          <label htmlFor={id} className="sr-only">{t("shop.search.query")}</label>
          <Icon icon={SearchIcon} className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-ink-subtle" />
          <input id={id} type="search" value={query} maxLength={80} placeholder={t("shop.search.query")} enterKeyHint="search" onChange={(e) => setQuery(e.target.value)}
            className="min-h-13 w-full rounded-full border border-field bg-surface pr-4 pl-12 text-[15px] text-ink placeholder:text-ink-subtle hover:border-ink-subtle focus-visible:border-ink" />
        </div>
        <Button type="submit" size="lg">{t("shop.search.submit")}</Button>
      </form>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
        <div role="group" aria-label={t("shop.search.mode")} className="flex flex-wrap gap-1.5">
          {MODES.map(([mode, key]) => <Chip key={mode} on={filters.mode === mode} onClick={() => onChange({ ...filters, mode })}>{t(`shop.search.${key}`)}</Chip>)}
        </div>
        {/* On a phone the finer filters are one row that scrolls sideways, so the first restaurant stays in view. */}
        <div className="-mx-4 flex gap-x-4 overflow-x-auto px-4 py-0.5 sm:contents">
        <div role="group" aria-label={t("shop.search.price")} className="flex shrink-0 gap-1.5 sm:shrink sm:flex-wrap">
          {[1, 2, 3].map((n) => (
            <Chip key={n} on={filters.maxPrice === n} label={t("shop.search.priceUpTo", { level: "$".repeat(n) })} onClick={() => onChange({ ...filters, maxPrice: filters.maxPrice === n ? null : n })}>{t("shop.search.priceUpTo", { level: "$".repeat(n) })}</Chip>
          ))}
        </div>
        <div role="group" aria-label={t("shop.search.dietary")} className="flex shrink-0 gap-1.5 sm:shrink sm:flex-wrap">
          {DIETS.map((d) => (
            <Chip key={d} on={filters.diets.includes(d)} onClick={() => onChange({ ...filters, diets: filters.diets.includes(d) ? filters.diets.filter((x) => x !== d) : [...filters.diets, d] })}>{t(`menu.dietary.${d}`)}</Chip>
          ))}
        </div>
        </div>
      </div>
    </div>
  );
}
