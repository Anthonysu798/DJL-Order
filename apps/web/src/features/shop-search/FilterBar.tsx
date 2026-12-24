// Search words, pickup or delivery, price and dietary needs. Every change applies at once; the words apply on submit. From
// 1024px the filters are a list at the left; below that, buttons in a row.
"use client";
import { useT } from "@maple/i18n";
import { Button, cx, Icon, SearchIcon, TickIcon } from "@maple/ui";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { DIETS, type Filters, type SearchMode } from "./filters.ts";

interface Props { readonly filters: Filters; readonly onChange: (next: Filters) => void }

function Choice({ on, onClick, many = false, children }: { readonly on: boolean; readonly onClick: () => void; readonly many?: boolean; readonly children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cx("inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-full px-4 text-left text-[15px] whitespace-nowrap transition-colors duration-150 md:w-full md:rounded-sm md:bg-transparent md:px-0 md:whitespace-normal",
        on ? "bg-ink font-medium text-surface md:text-ink" : "bg-fill text-ink hover:bg-fill-hover md:text-ink-muted md:hover:bg-transparent md:hover:text-ink")}>
      <span aria-hidden className={cx("hidden size-[18px] shrink-0 place-items-center border md:grid", many ? "rounded-[5px]" : "rounded-full", on ? "border-ink bg-ink text-surface" : "border-field")}>
        {on ? many ? <Icon icon={TickIcon} size={12} /> : <span className="size-1.5 rounded-full bg-surface" /> : null}
      </span>
      {children}
    </button>
  );
}

function Group({ label, className, children }: { readonly label: string; readonly className?: string; readonly children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={cx("flex gap-1.5 md:flex-col md:gap-0", className)}>
      <p aria-hidden className="mb-1 hidden text-base font-bold text-ink md:block">{label}</p>
      {children}
    </div>
  );
}

const MODES: readonly (readonly [SearchMode, "either" | "pickup" | "delivery"])[] = [["EITHER", "either"], ["PICKUP", "pickup"], ["DELIVERY", "delivery"]];

export function SearchWords({ filters, onChange }: Props) {
  const t = useT();
  const id = useId();
  const [query, setQuery] = useState(filters.query);
  const [seen, setSeen] = useState(filters.query);
  if (seen !== filters.query) { setSeen(filters.query); setQuery(filters.query); } // back button or "clear filters"
  const submit = (e: FormEvent) => { e.preventDefault(); onChange({ ...filters, query: query.trim() }); };
  return (
    <form role="search" onSubmit={submit} className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <label htmlFor={id} className="sr-only">{t("shop.search.query")}</label>
        <Icon icon={SearchIcon} className="pointer-events-none absolute top-1/2 left-3.5 hidden -translate-y-1/2 text-ink-subtle sm:block" />
        <input id={id} type="search" value={query} maxLength={80} placeholder={t("shop.search.query")} enterKeyHint="search" onChange={(e) => setQuery(e.target.value)}
          className="min-h-12 w-full rounded-sm border border-transparent bg-fill px-3.5 text-base text-ink placeholder:text-ink-subtle hover:bg-fill-hover sm:pl-10.5" />
      </div>
      <Button type="submit" variant="primary" size="lg" shape="key" aria-label={t("shop.search.submit")} className="px-3.5 sm:px-6">
        <Icon icon={SearchIcon} className="sm:hidden" /><span className="hidden sm:inline">{t("shop.search.submit")}</span>
      </Button>
    </form>
  );
}

export function FilterBar({ filters, onChange }: Props) {
  const t = useT();
  const diet = (d: (typeof DIETS)[number]) => (filters.diets.includes(d) ? filters.diets.filter((x) => x !== d) : [...filters.diets, d]);
  return (
    <div className="flex min-w-0 flex-col gap-2 md:gap-6">
      <Group label={t("shop.search.mode")} className="flex-wrap">
        {MODES.map(([mode, key]) => <Choice key={mode} on={filters.mode === mode} onClick={() => onChange({ ...filters, mode })}>{t(`shop.search.${key}`)}</Choice>)}
      </Group>
      {/* On a phone the finer filters are one row that scrolls sideways, so the first restaurant stays in view. */}
      <div className="-mx-4 flex gap-x-4 overflow-x-auto px-4 py-0.5 sm:-mx-6 sm:px-6 md:contents">
        <Group label={t("shop.search.price")}>
          {[1, 2, 3].map((n) => (
            <Choice key={n} on={filters.maxPrice === n} onClick={() => onChange({ ...filters, maxPrice: filters.maxPrice === n ? null : n })}>{t("shop.search.priceUpTo", { level: "$".repeat(n) })}</Choice>
          ))}
        </Group>
        <Group label={t("shop.search.dietary")}>
          {DIETS.map((d) => <Choice key={d} many on={filters.diets.includes(d)} onClick={() => onChange({ ...filters, diets: diet(d) })}>{t(`menu.dietary.${d}`)}</Choice>)}
        </Group>
      </div>
    </div>
  );
}
