// The menu, set like a printed one: name, dots, price, with the words underneath. The whole entry opens the item;
// sold-out items stay listed.
"use client";
import type { PublicCategory, PublicItem } from "@maple/contracts";
import { formatCents, formatServiceTimes, useLocale, useT } from "@maple/i18n";
import { cx } from "@maple/ui";
import { sectionId } from "./CategoryNav.tsx";
import { ItemFacts } from "./ItemFacts.tsx";
import { shownName, startsFrom, type Groups } from "./menuModel.ts";

function ItemCell({ item, groups, onOpen }: { readonly item: PublicItem; readonly groups: Groups; readonly onOpen: (item: PublicItem) => void }) {
  const t = useT();
  const locale = useLocale();
  const price = formatCents(item.price_cents, locale);
  const { name, original } = shownName(item, locale);
  const about = item.description_short ?? item.description;
  return (
    <li className="group relative flex flex-col gap-1 py-4">
      <div className="flex items-baseline gap-2">
        <h3 className="m-leader">
          <button type="button" onClick={() => onOpen(item)}
            className={cx("text-left font-display text-xl leading-7 font-medium break-words transition-colors after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus",
              item.available ? "text-ink group-hover:text-accent" : "text-ink-subtle line-through decoration-danger")}>{name}</button>
        </h3>
        <p className="m-tnum shrink-0 text-[17px] text-ink">{item.available ? (startsFrom(item, groups) ? t("shop.store.from", { price }) : price) : t(item.unavailable_reason === "NOT_SERVED_NOW" ? "shop.store.notServedNow" : "shop.store.soldOut")}</p>
      </div>
      <div className="flex max-w-[52ch] flex-col gap-1 pr-10">
        {original ? <p className="text-sm break-words text-ink-subtle">{original}</p> : null}
        {about ? <p className="line-clamp-2 text-[15px] break-words text-ink-muted">{about}</p> : null}
        <ItemFacts item={item} />
      </div>
    </li>
  );
}

export function MenuList({ categories, groups, onOpen }: { readonly categories: readonly PublicCategory[]; readonly groups: Groups; readonly onOpen: (item: PublicItem) => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="flex flex-col gap-14">
      {categories.map((c) => (
        <section key={c.category_id} id={sectionId(c.category_id)} aria-labelledby={`${sectionId(c.category_id)}-title`} className="scroll-mt-32">
          <h2 id={`${sectionId(c.category_id)}-title`} className="mb-2 flex flex-wrap items-baseline gap-x-3 font-display text-[28px] font-medium tracking-[-0.01em] text-ink">
            {shownName(c, locale).name}
            {c.available_windows ? <span className="m-tnum font-sans text-sm font-normal text-ink-subtle">{t("shop.store.servedAt", { times: formatServiceTimes(c.available_windows, locale) })}</span>
              : c.served_now ? null : <span className="font-sans text-sm font-normal text-ink-subtle">{t("shop.store.notServedNow")}</span>}
          </h2>
          <ul className="grid gap-x-16 md:grid-cols-2">
            {c.items.map((i) => <ItemCell key={i.stable_key} item={i} groups={groups} onOpen={onOpen} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
