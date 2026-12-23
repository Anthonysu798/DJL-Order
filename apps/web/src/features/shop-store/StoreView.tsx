// /s/[slug] (07 UX-003, UX-004): the restaurant, its menu, and adding to the cart.
"use client";
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Button, cx, EmptyState, Icon, SearchIcon } from "@maple/ui";
import { useId, useMemo, useState } from "react";
import { readSavedCart, writeSavedCart, type Mode } from "../cart-memory/index.ts";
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
  return (
    <main id="main" className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 px-4 py-6 pb-36 sm:px-6 sm:py-12 sm:pb-36 lg:px-8">
      <StoreIntro store={menu.store} />
      <p role="status" className="sr-only">{added}</p>
      {empty ? <EmptyState title={t("shop.store.emptyMenu")} /> : (
        <>
          <div className="m-glass sticky top-2 z-20 -mx-2 flex flex-col gap-1 rounded-[28px] border border-line p-1.5 shadow-card sm:mx-0 md:flex-row-reverse md:items-center md:justify-between md:gap-4 md:rounded-full">
            <div className={cx("relative shrink-0", menu.categories.length > 1 ? "md:w-64" : "md:flex-1")}>
              <label htmlFor={searchId} className="sr-only">{t("shop.store.searchLabel")}</label>
              <Icon icon={SearchIcon} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-subtle" />
              <input id={searchId} type="search" value={query} maxLength={60} placeholder={t("shop.store.searchLabel")} onChange={(e) => setQuery(e.target.value)}
                className="min-h-11 w-full rounded-full border border-field bg-surface pr-4 pl-11 text-[15px] text-ink placeholder:text-ink-subtle hover:border-line-strong focus-visible:border-ink" />
            </div>
            <div className="min-w-0"><CategoryNav categories={shown} /></div>
          </div>
          {shown.length > 0 ? <MenuList categories={shown} groups={groups} onOpen={open} /> : (
            <EmptyState icon={SearchIcon} title={t("shop.store.noMatch", { query: query.trim() })} action={<Button onClick={() => setQuery("")}>{t("shop.store.clearSearch")}</Button>} />
          )}
          <p className="max-w-[70ch] text-sm text-ink-subtle">{t("shop.store.allergenNote")}</p>
        </>
      )}
      {item && !clash ? <ItemSheet key={item.stable_key} item={item} groups={groups} orderable={canOrder(menu)} busy={cart.busy} problem={problem} onClose={() => setItem(null)} onAdd={add} /> : null}
      {clash ? <ReplaceCart current={clash.current} onKeep={() => { setClash(null); setItem(null); }} onReplace={() => { writeSavedCart(null); setClash(null); void put(clash.line); }} /> : null}
    </main>
  );
}
