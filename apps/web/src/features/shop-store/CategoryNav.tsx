// Section links that stay in reach while the menu scrolls: a row on phones, a list at the left from 1024px. The one being read is marked. Real links, so they work with
// the keyboard and before the script has loaded.
"use client";
import type { PublicCategory } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { cx } from "@maple/ui";
import { shownName } from "./menuModel.ts";
import { useEffect, useRef, useState } from "react";

export const sectionId = (categoryId: string) => `section-${categoryId}`;

export function CategoryNav({ categories }: { readonly categories: readonly PublicCategory[] }) {
  const t = useT();
  const locale = useLocale();
  const [current, setCurrent] = useState<string | null>(categories[0]?.category_id ?? null);
  const list = useRef<HTMLUListElement>(null);
  const ids = categories.map((c) => c.category_id).join(",");

  useEffect(() => {
    const visible = new Set<string>();
    const order = ids.split(",").filter(Boolean);
    const watcher = new IntersectionObserver((entries) => {
      for (const e of entries) { const id = e.target.id.slice("section-".length); if (e.isIntersecting) visible.add(id); else visible.delete(id); }
      const first = order.find((id) => visible.has(id));
      if (first) setCurrent(first);
    }, { rootMargin: "-96px 0px -55% 0px" });
    for (const id of order) { const el = document.getElementById(sectionId(id)); if (el) watcher.observe(el); }
    return () => watcher.disconnect();
  }, [ids]);
  useEffect(() => {
    const row = list.current;
    const chip = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && chip) row.scrollTo({ left: chip.offsetLeft - 16 }); // scrolls the row only, never the page
  }, [current]);

  if (categories.length < 2) return null;
  return (
    <nav aria-label={t("shop.store.categories")}>
      <ul ref={list} className="relative flex gap-6 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6 md:flex-col md:gap-0 md:px-0">
        {categories.map((c) => {
          const here = c.category_id === current;
          return (
            <li key={c.category_id} className="shrink-0">
              <a href={`#${sectionId(c.category_id)}`} aria-current={here ? "location" : undefined}
                className={cx("inline-flex min-h-12 items-center border-b-2 text-[15px] whitespace-nowrap transition-colors duration-150 focus-visible:-outline-offset-2 md:min-h-11 md:w-full md:border-b-0 md:border-l-2 md:py-2 md:pl-4 md:whitespace-normal",
                  here ? "border-ink font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink md:border-line")}>{shownName(c, locale).name}</a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
