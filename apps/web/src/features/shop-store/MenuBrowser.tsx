// The menu to look through and choose from: search, sections, dishes, and the sheet of the one that is open. Where a chosen
// dish goes is up to the page around it: this person's cart, or a friend's group order.
"use client";
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Blank, Button, cx, Icon, SearchIcon } from "@maple/ui";
import { useId, useMemo, useState } from "react";
import type { AddLine } from "../shop-cart/index.ts";
import { CategoryNav } from "./CategoryNav.tsx";
import { ItemSheet } from "./ItemSheet.tsx";
import { MenuList } from "./MenuList.tsx";
import { filterCategories, groupsOf } from "./menuModel.ts";

interface Props {
  readonly menu: PublicMenuResponse;
  readonly orderable: boolean;
  readonly busy: boolean;
  readonly problem: string | null;
  /** The open dish. */
  readonly item: PublicItem | null;
  readonly onItem: (item: PublicItem | null) => void;
  readonly onAdd: (line: AddLine) => void;
}

export function MenuBrowser({ menu, orderable, busy, problem, item, onItem, onAdd }: Props) {
  const t = useT();
  const searchId = useId();
  const groups = useMemo(() => groupsOf(menu), [menu]);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => filterCategories(menu.categories, query), [menu, query]);
  const sections = menu.categories.length > 1;
  return (
    <>
      {menu.categories.every((c) => c.items.length === 0) ? <div className="border-t border-line"><Blank title={t("shop.store.emptyMenu")} /></div> : (
        <div className={cx("border-t border-line pt-6 md:pt-8", sections && "md:grid md:grid-cols-[208px_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-x-12")}>
          <div className={cx("relative max-w-[420px]", sections && "md:col-start-2")}>
            <label htmlFor={searchId} className="sr-only">{t("shop.store.searchLabel")}</label>
            <Icon icon={SearchIcon} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-subtle" />
            <input id={searchId} type="search" value={query} maxLength={60} placeholder={t("shop.store.searchLabel")} onChange={(e) => setQuery(e.target.value)}
              className="min-h-11 w-full rounded-sm border border-transparent bg-fill pr-3 pl-10.5 text-base text-ink placeholder:text-ink-subtle hover:bg-fill-hover" />
          </div>
          {sections ? (
            <div className="sticky top-0 z-20 -mx-4 mt-2 border-b border-line bg-surface sm:-mx-6 md:top-8 md:col-start-1 md:row-span-2 md:row-start-1 md:mx-0 md:mt-0 md:max-h-[calc(100dvh-64px)] md:self-start md:overflow-y-auto md:border-b-0">
              <CategoryNav categories={shown} />
            </div>
          ) : null}
          <div className={cx("min-w-0 pt-8", sections && "md:col-start-2")}>
            {shown.length > 0 ? <MenuList categories={shown} groups={groups} onOpen={onItem} /> : (
              <Blank icon={SearchIcon} title={t("shop.store.noMatch", { query: query.trim() })} action={<Button shape="key" onClick={() => setQuery("")}>{t("shop.store.clearSearch")}</Button>} />
            )}
            <p className="mt-10 border-t border-line pt-5 text-sm text-ink-subtle">{t("shop.store.allergenNote")}</p>
          </div>
        </div>
      )}
      {item ? <ItemSheet key={item.stable_key} item={item} groups={groups} orderable={orderable} busy={busy} problem={problem} onClose={() => onItem(null)} onAdd={onAdd} /> : null}
    </>
  );
}
