// Category list (left pane ≥1024px, a scrolling chip row below). Selecting filters the item list.
"use client";
import type { MenuWire } from "@maple/contracts";
import { formatServiceTimes, useLocale, useT } from "@maple/i18n";
import { cx } from "@maple/ui";
import type { ReactNode } from "react";
import { AddCategory } from "./AddCategory.tsx";

interface Props {
  readonly menu: MenuWire;
  readonly selected: string | null;
  readonly onSelect: (key: string | null) => void;
  /** Present only for people who can edit the draft. */
  readonly onAddCategory?: (name: string) => Promise<boolean>;
  readonly pending?: boolean;
  readonly children?: ReactNode;
}

export function CategoryRail({ menu, selected, onSelect, onAddCategory, pending = false, children }: Props) {
  const t = useT();
  const count = (key: string | null) => (key === null ? menu.items.length : menu.items.filter((i) => i.category_key === key).length);
  const locale = useLocale();
  const entries: { key: string | null; name: string; times?: string }[] = [
    { key: null, name: t("menu.categories.all") },
    ...[...menu.categories].sort((a, b) => a.sort - b.sort).map((c) => ({ key: c.key, name: c.name, ...(c.available_windows ? { times: formatServiceTimes(c.available_windows, locale) } : {}) })),
  ];
  return (
    <nav aria-label={t("menu.categories.label")} className="flex min-w-0 flex-col gap-2">
      <ul className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
        {entries.map((c) => {
          const active = c.key === selected;
          return (
            <li key={c.key ?? "all"} className="shrink-0">
              <button type="button" onClick={() => onSelect(c.key)} aria-current={active ? "true" : undefined}
                className={cx(
                  "flex min-h-11 w-full items-center justify-between gap-3 rounded-sm px-3 py-1.5 text-left text-[15px] whitespace-nowrap",
                  "border transition-colors duration-150",
                  active ? "border-line bg-surface font-medium text-ink" : "border-line bg-surface text-ink-muted hover:text-ink lg:border-transparent lg:bg-transparent lg:hover:bg-[color-mix(in_srgb,var(--m-ink)_5%,transparent)]",
                )}>
                <span className="min-w-0"><span className="block truncate">{c.name}</span>{c.times ? <span className="m-tnum hidden text-[13px] leading-snug font-normal whitespace-normal text-ink-subtle lg:block">{c.times}</span> : null}</span>
                <span className="m-tnum text-sm text-ink-subtle">{count(c.key)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {onAddCategory ? <AddCategory onAdd={onAddCategory} pending={pending} prominent={menu.categories.length === 0} /> : null}
      {children}
    </nav>
  );
}
