// The menu as it is printed: name, price, what it is, between thin rules. The whole entry opens the item; sold-out items
// stay listed.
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
    <li className="group relative flex items-start justify-between gap-4 border-t border-line py-5">
      <div className="min-w-0">
        <h3>
          <button type="button" onClick={() => onOpen(item)}
            className={cx("text-left text-[17px] leading-6 font-medium break-words decoration-line-strong underline-offset-4 group-hover:underline after:absolute after:inset-0 after:rounded-sm focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus",
              item.available ? "text-ink" : "text-ink-subtle")}>{name}</button>
        </h3>
        {original ? <p className="text-sm break-words text-ink-subtle">{original}</p> : null}
        <p className={cx("m-tnum mt-0.5 text-[15px]", item.available ? "text-ink" : "text-ink-muted")}>{item.available ? (startsFrom(item, groups) ? t("shop.store.from", { price }) : price) : t(item.unavailable_reason === "NOT_SERVED_NOW" ? "shop.store.notServedNow" : "shop.store.soldOut")}</p>
        {about ? <p className="mt-2 line-clamp-2 text-[15px] break-words text-ink-muted">{about}</p> : null}
        <div className="mt-1"><ItemFacts item={item} groups={groups} /></div>
      </div>
      {item.available ? <span aria-hidden className="pointer-events-none grid size-9 shrink-0 place-items-center rounded-full bg-fill text-ink transition-colors duration-150 group-hover:bg-ink group-hover:text-surface"><Icon icon={AddIcon} size={18} /></span> : null}
    </li>
  );
}

export function MenuList({ categories, groups, onOpen }: { readonly categories: readonly PublicCategory[]; readonly groups: Groups; readonly onOpen: (item: PublicItem) => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="flex flex-col gap-12">
      {categories.map((c) => (
        <section key={c.category_id} id={sectionId(c.category_id)} aria-labelledby={`${sectionId(c.category_id)}-title`} className="scroll-mt-20 md:scroll-mt-8">
          <h2 id={`${sectionId(c.category_id)}-title`} className="mb-4 flex flex-wrap items-baseline gap-x-3 text-2xl leading-8 font-bold tracking-[-0.01em] text-ink">
            {shownName(c, locale).name}
            {c.available_windows ? <span className="m-tnum text-sm tracking-normal font-normal text-ink-subtle">{t("shop.store.servedAt", { times: formatServiceTimes(c.available_windows, locale) })}</span>
              : c.served_now ? null : <span className="text-sm font-normal tracking-normal text-ink-subtle">{t("shop.store.notServedNow")}</span>}
          </h2>
          <ul className="grid gap-x-10 sm:grid-cols-2">
            {c.items.map((i) => <ItemCell key={i.stable_key} item={i} groups={groups} onOpen={onOpen} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
