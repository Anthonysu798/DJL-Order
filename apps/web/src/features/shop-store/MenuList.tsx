// The menu, section by section: a heading with how many dishes are shown under it, then the dishes as cards, two across
// where there is room. A section served only at certain hours says when.
"use client";
import type { PublicCategory, PublicItem } from "@maple/contracts";
import { formatServiceTimes, useLocale, useT } from "@maple/i18n";
import { sectionId } from "./CategoryNav.tsx";
import { MenuCard, type AddState } from "./MenuCard.tsx";
import { shownName, type Groups } from "./menuModel.ts";

interface Props {
  readonly categories: readonly PublicCategory[];
  readonly groups: Groups;
  readonly orderable: boolean;
  readonly busy: boolean;
  /** What the "+" of one dish is doing, by the dish's key. */
  readonly addingOf: (key: string) => AddState;
  /** Why one dish could not be added, by the dish's key. */
  readonly problemOf: (key: string) => string | null;
  readonly onOpen: (item: PublicItem) => void;
  readonly onAdd: (item: PublicItem) => void;
}

export function MenuList({ categories, groups, orderable, busy, addingOf, problemOf, onOpen, onAdd }: Props) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      {categories.map((c) => {
        const id = sectionId(c.category_id);
        const served = c.available_windows ? t("shop.store.servedAt", { times: formatServiceTimes(c.available_windows, locale) }) : c.served_now ? null : t("shop.store.notServedNow");
        return (
          <section key={c.category_id} id={id} tabIndex={-1} aria-labelledby={`${id}-title`} className="st-sec">
            <div className="st-sec-h">
              <h2 id={`${id}-title`}>{shownName(c, locale).name}</h2>
              <span className="m">{t("store.menu.dishes", { count: c.items.length })}</span>
            </div>
            {served ? <p className="m st-sec-s">{served}</p> : null}
            <ul className="st-items">
              {c.items.map((i) => (
                <MenuCard key={i.stable_key} item={i} groups={groups} orderable={orderable} busy={busy} adding={addingOf(i.stable_key)} problem={problemOf(i.stable_key)} onOpen={onOpen} onAdd={onAdd} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
