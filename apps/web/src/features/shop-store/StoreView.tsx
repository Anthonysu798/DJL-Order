// /s/[slug] (07 UX-003, UX-004): the restaurant, its menu, and adding to the cart.
"use client";
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Blank, Button, cx, Icon, SearchIcon } from "@maple/ui";
import { useId, useMemo, useState } from "react";
import { readSavedCart, writeSavedCart, type Mode } from "../cart-memory/index.ts";
import { PLAIN_WIDTH } from "../plain-page/index.ts";
import { useAddToCart, type AddLine } from "../shop-cart/index.ts";
import { CategoryNav } from "./CategoryNav.tsx";
import { ItemSheet } from "./ItemSheet.tsx";
import { MenuList } from "./MenuList.tsx";
import { canOrder, filterCategories, groupsOf } from "./menuModel.ts";
import { ReplaceCart } from "./ReplaceCart.tsx";
import { StoreIntro } from "./StoreIntro.tsx";

function modesOf(store: PublicMenuResponse["store"]): readonly Mode[] {
  return [...(store.accepts_pickup ? ["PICKUP" as const] : []), ...(store.accepts_delivery ? ["DELIVERY" as const] : [])];
}

export function StoreView({ menu }: { readonly menu: PublicMenuResponse }) {
  const t = useT();
  const locale = useLocale();
  const searchId = useId();
  const groups = useMemo(() => groupsOf(menu), [menu]);
  const [query, setQuery] = useState("");
  const [item, setItem] = useState<PublicItem | null>(null);
  const [clash, setClash] = useState<{ readonly line: AddLine; readonly current: string } | null>(null);
  const [added, setAdded] = useState("");
  const cart = useAddToCart({ slug: menu.store.slug, modes: modesOf(menu.store) });
  const shown = useMemo(() => filterCategories(menu.categories, query), [menu, query]);
  const problem = cart.problem ? t(cart.problem.key, cart.problem.minCents !== null ? { amount: formatCents(cart.problem.minCents, locale) } : {}) : null;

  const open = (next: PublicItem) => { cart.clear(); setItem(next); };
  const put = async (line: AddLine) => {
    if (!(await cart.add(line))) return;
    setAdded(t("shop.item.added", { name: item?.name ?? "" }));
    setItem(null);
  };
  const add = (line: AddLine) => {
    const held = readSavedCart();
    if (held && held.slug !== menu.store.slug && held.count > 0) setClash({ line, current: held.storeName });
    else void put(line);
  };
  const empty = menu.categories.every((c) => c.items.length === 0);
  const sections = menu.categories.length > 1;
  return (
    <main id="main" className={`${PLAIN_WIDTH} flex-1 pb-36`}>
      <StoreIntro store={menu.store} />
      <p role="status" className="sr-only">{added}</p>
      {empty ? <div className="border-t border-line"><Blank title={t("shop.store.emptyMenu")} /></div> : (
        <div className={cx("border-t border-line pt-6 md:pt-8", sections && "md:grid md:grid-cols-[208px_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-x-12")}>
          <div className={cx("relative max-w-[420px]", sections && "md:col-start-2")}>
            <label htmlFor={searchId} className="sr-only">{t("shop.store.searchLabel")}</label>
            <Icon icon={SearchIcon} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-subtle" />
            <input id={searchId} type="search" value={query} maxLength={60} placeholder={t("shop.store.searchLabel")} onChange={(e) => setQuery(e.target.value)}
              className="min-h-11 w-full rounded-sm border border-field bg-surface pr-3 pl-10.5 text-base text-ink placeholder:text-ink-subtle hover:border-ink-subtle" />
          </div>
          {sections ? (
            <div className="sticky top-0 z-20 -mx-4 mt-2 border-b border-line bg-surface sm:-mx-6 md:top-8 md:col-start-1 md:row-span-2 md:row-start-1 md:mx-0 md:mt-0 md:max-h-[calc(100dvh-64px)] md:self-start md:overflow-y-auto md:border-b-0">
              <CategoryNav categories={shown} />
            </div>
          ) : null}
          <div className={cx("min-w-0 pt-8", sections && "md:col-start-2")}>
            {shown.length > 0 ? <MenuList categories={shown} groups={groups} onOpen={open} /> : (
              <Blank icon={SearchIcon} title={t("shop.store.noMatch", { query: query.trim() })} action={<Button shape="key" onClick={() => setQuery("")}>{t("shop.store.clearSearch")}</Button>} />
            )}
            <p className="mt-10 border-t border-line pt-5 text-sm text-ink-subtle">{t("shop.store.allergenNote")}</p>
          </div>
        </div>
      )}
      {item && !clash ? <ItemSheet key={item.stable_key} item={item} groups={groups} orderable={canOrder(menu)} busy={cart.busy} problem={problem} onClose={() => setItem(null)} onAdd={add} /> : null}
      {clash ? <ReplaceCart current={clash.current} onKeep={() => { setClash(null); setItem(null); }} onReplace={() => { writeSavedCart(null); setClash(null); void put(clash.line); }} /> : null}
    </main>
  );
}
