// The menu as cards: name, what it is, price. The whole card opens the item;
// sold-out items stay listed.
"use client";
import type { PublicCategory, PublicItem } from "@maple/contracts";
import { formatCents, formatServiceTimes, useLocale, useT } from "@maple/i18n";
import { AddIcon, cx, Icon } from "@maple/ui";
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
    <li className={cx("m-card m-lift m-glow m-reveal group flex flex-col justify-between gap-6 p-5 sm:p-6", !item.available && "m-hatch shadow-none")}>
      <div className="relative flex flex-col gap-1.5">
        <h3>
          <button type="button" onClick={() => onOpen(item)}
            className={cx("text-left font-display text-[22px] leading-7 font-medium break-words after:absolute after:-inset-5 after:rounded-[26px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus sm:after:-inset-6",
              item.available ? "text-ink" : "text-ink-subtle line-through decoration-danger")}>{name}</button>
        </h3>
        {original ? <p className="text-sm break-words text-ink-subtle">{original}</p> : null}
        {about ? <p className="line-clamp-2 text-[15px] break-words text-ink-muted">{about}</p> : null}
        <ItemFacts item={item} />
      </div>
      <div className="pointer-events-none relative flex min-h-11 items-center justify-between gap-3">
        <p className={cx("m-tnum", item.available ? "text-lg font-medium text-ink" : "text-[15px] text-ink-muted")}>{item.available ? (startsFrom(item, groups) ? t("shop.store.from", { price }) : price) : t(item.unavailable_reason === "NOT_SERVED_NOW" ? "shop.store.notServedNow" : "shop.store.soldOut")}</p>
        {item.available ? <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-[background-color,color,rotate] duration-300 ease-[var(--ease-spring)] group-hover:rotate-90 group-hover:bg-ink group-hover:text-bg"><Icon icon={AddIcon} size={20} /></span> : null}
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
          <h2 id={`${sectionId(c.category_id)}-title`} className="mb-5 flex flex-wrap items-baseline gap-x-3 font-display text-[32px] font-medium tracking-[-0.01em] text-ink">
            {shownName(c, locale).name}
            {c.available_windows ? <span className="m-tnum font-sans text-sm font-normal text-ink-subtle">{t("shop.store.servedAt", { times: formatServiceTimes(c.available_windows, locale) })}</span>
              : c.served_now ? null : <span className="font-sans text-sm font-normal text-ink-subtle">{t("shop.store.notServedNow")}</span>}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {c.items.map((i) => <ItemCell key={i.stable_key} item={i} groups={groups} onOpen={onOpen} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
