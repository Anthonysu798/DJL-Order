// The menu to look through and choose from: search, a vegetarian filter, sections, dishes, and the sheet of the one that
// is open. Where a chosen dish goes is up to the page around it: this person's cart, or a friend's group order.
"use client";
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { cx, Icon, Leaf01Icon, Search01Icon } from "@maple/ui";
import { useMemo, useState } from "react";
import type { AddLine } from "../shop-cart/index.ts";
import { CategoryNav } from "./CategoryNav.tsx";
import { ItemSheet } from "./ItemSheet.tsx";
import { MenuList } from "./MenuList.tsx";
import { addsAtOnce, filterCategories, groupsOf, hasVegetarian } from "./menuModel.ts";
import { useQuickAdd, type AddAnswer } from "./useQuickAdd.ts";
import "./styles/store.css";

interface Props {
  readonly menu: PublicMenuResponse;
  readonly orderable: boolean;
  readonly busy: boolean;
  readonly problem: string | null;
  /** The open dish. */
  readonly item: PublicItem | null;
  readonly onItem: (item: PublicItem | null) => void;
  /** May answer whether the dish went in (a promise of true or false); the cards then show it. */
  readonly onAdd: (line: AddLine) => AddAnswer;
  /** The "+" of a dish with nothing to choose adds it at once. Without this every "+" opens the dish, as the card does. */
  readonly quickAdd?: boolean;
}

interface ToolsProps { readonly query: string; readonly onQuery: (q: string) => void; readonly vegetarian: boolean | null; readonly onVegetarian: (on: boolean) => void }

/** `vegetarian` is null when no dish on this menu is tagged vegetarian or vegan: a filter that finds nothing is not offered. */
function MenuTools({ query, onQuery, vegetarian, onVegetarian }: ToolsProps) {
  const t = useT();
  return (
    <div className="st-tools">
      <label className="st-search">
        <Icon icon={Search01Icon} className="i" />
        <input type="search" value={query} maxLength={60} placeholder={t("shop.store.searchLabel")} aria-label={t("shop.store.searchLabel")} onChange={(e) => onQuery(e.target.value)} />
      </label>
      {vegetarian === null ? null : (
        <button type="button" className={cx("chip press", vegetarian && "on")} aria-pressed={vegetarian} onClick={() => onVegetarian(!vegetarian)}>
          <Icon icon={Leaf01Icon} className="i s" />{t("menu.dietary.VEGETARIAN")}
        </button>
      )}
    </div>
  );
}

function NoMatch({ query, vegetarian, onClear }: { readonly query: string; readonly vegetarian: boolean; readonly onClear: () => void }) {
  const t = useT();
  const words = !query ? t("store.menu.noMatchVegetarian") : vegetarian ? t("store.menu.noMatchBoth", { query }) : t("shop.store.noMatch", { query });
  return (
    <div className="st-empty" role="status">
      <p className="t">{t("store.menu.noMatchTitle")}</p>
      <p className="m">{words}</p>
      <button type="button" className="btn k press" onClick={onClear}>{t("store.menu.showAll")}</button>
    </div>
  );
}

export function MenuBrowser({ menu, orderable, busy, problem, item, onItem, onAdd, quickAdd = false }: Props) {
  const t = useT();
  const groups = useMemo(() => groupsOf(menu), [menu]);
  const [query, setQuery] = useState("");
  const [vegOn, setVegOn] = useState(false);
  const canFilter = useMemo(() => hasVegetarian(menu.categories), [menu]);
  const vegetarian = canFilter && vegOn;
  const shown = useMemo(() => filterCategories(menu.categories, query, vegetarian), [menu, query, vegetarian]);
  const quick = useQuickAdd(onAdd);
  const empty = menu.categories.every((c) => c.items.length === 0);
  const open = (next: PublicItem | null) => { quick.forget(); onItem(next); };
  const plus = (dish: PublicItem) => { if (quickAdd && addsAtOnce(dish)) void quick.add(dish); else open(dish); };
  return (
    <>
      {empty ? <div className="st-empty"><p className="t">{t("shop.store.emptyMenu")}</p></div> : (
        <>
          <MenuTools query={query} onQuery={setQuery} vegetarian={canFilter ? vegOn : null} onVegetarian={setVegOn} />
          {menu.categories.length > 1 ? <CategoryNav categories={shown} /> : null}
          {shown.length > 0 ? (
            <MenuList categories={shown} groups={groups} orderable={orderable} busy={busy} addingOf={quick.stateOf}
              problemOf={(key) => (!item && quick.failed === key ? problem : null)} onOpen={open} onAdd={plus} />
          ) : <NoMatch query={query.trim()} vegetarian={vegetarian} onClear={() => { setQuery(""); setVegOn(false); }} />}
          <p className="m st-fine">{t("shop.store.allergenNote")}</p>
        </>
      )}
      {item ? <ItemSheet key={item.stable_key} item={item} groups={groups} orderable={orderable} busy={busy} problem={problem} onClose={() => onItem(null)} onAdd={onAdd} /> : null}
    </>
  );
}
