// Section links that stay in reach while the menu scrolls; the one being read is marked. Real links, so they work with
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
    }, { rootMargin: "-140px 0px -55% 0px" });
    for (const id of order) { const el = document.getElementById(sectionId(id)); if (el) watcher.observe(el); }
    return () => watcher.disconnect();
  }, [ids]);
  useEffect(() => {
    const row = list.current;
    const chip = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && chip) row.scrollTo({ left: chip.offsetLeft - row.offsetLeft - 16 }); // scrolls the row only, never the page
  }, [current]);

  if (categories.length < 2) return null;
  return (
    <nav aria-label={t("shop.store.categories")}>
      <ul ref={list} className="relative flex gap-1 overflow-x-auto rounded-full [scrollbar-width:none]">
        {categories.map((c) => {
          const here = c.category_id === current;
          return (
            <li key={c.category_id} className="shrink-0">
              <a href={`#${sectionId(c.category_id)}`} aria-current={here ? "location" : undefined}
                className={cx("m-press inline-flex min-h-11 items-center rounded-full px-4 text-[15px] whitespace-nowrap focus-visible:-outline-offset-2", here ? "bg-ink font-medium text-bg" : "text-ink-muted hover:text-ink")}>{shownName(c, locale).name}</a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
