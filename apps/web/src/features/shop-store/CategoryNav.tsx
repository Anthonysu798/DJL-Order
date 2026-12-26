// Section links that stay in reach while the menu scrolls: one row under the top bar, with a rule that slides under the
// section being read. Real links, so they work with the keyboard and before the script has loaded.
"use client";
import type { PublicCategory } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { shownName } from "./menuModel.ts";

export const sectionId = (categoryId: string) => `section-${categoryId}`;

/** After a tap the page is still travelling: what scrolls past on the way does not take the mark. */
const TRAVEL_MS = 900;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function CategoryNav({ categories }: { readonly categories: readonly PublicCategory[] }) {
  const t = useT();
  const locale = useLocale();
  const [chosen, setChosen] = useState<string | null>(null);
  const row = useRef<HTMLElement>(null);
  const travelling = useRef(0);
  const ids = categories.map((c) => c.category_id).join(",");
  const current = categories.some((c) => c.category_id === chosen) ? chosen : categories[0]?.category_id ?? null;

  useEffect(() => {
    const visible = new Set<string>();
    const order = ids.split(",").filter(Boolean);
    const watcher = new IntersectionObserver((entries) => {
      for (const e of entries) { const id = e.target.id.slice("section-".length); if (e.isIntersecting) visible.add(id); else visible.delete(id); }
      const first = order.find((id) => visible.has(id));
      if (first && Date.now() > travelling.current) setChosen(first);
    }, { rootMargin: "-128px 0px -55% 0px" });
    for (const id of order) { const el = document.getElementById(sectionId(id)); if (el) watcher.observe(el); }
    return () => watcher.disconnect();
  }, [ids]);
  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>("[aria-current]");
    if (row.current && tab) row.current.scrollTo({ left: tab.offsetLeft - 16, behavior: calm() ? "auto" : "smooth" }); // scrolls the row only, never the page
  }, [current]);

  const go = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    const section = document.getElementById(sectionId(id));
    if (!section || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    travelling.current = Date.now() + TRAVEL_MS;
    setChosen(id);
    section.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
    section.focus({ preventScroll: true }); // the keyboard carries on from the section, as it would after a plain link
  };

  if (categories.length === 0) return null;
  return (
    <nav ref={row} className="st-tabs" aria-label={t("shop.store.categories")}>
      {categories.map((c) => (
        <a key={c.category_id} className="st-tab" href={`#${sectionId(c.category_id)}`} aria-current={c.category_id === current ? "location" : undefined}
          onClick={(e) => go(e, c.category_id)}>{shownName(c, locale).name}</a>
      ))}
    </nav>
  );
}
