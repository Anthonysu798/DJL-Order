// /s/[slug] (07 UX-003, UX-004): the restaurant, its menu, and adding to the cart. The order itself is the cart
// feature's panel at the right; where there is no room for it, a bar at the bottom leads to the order.
"use client";
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { ArrowLeft02Icon, Icon, OfflineIcon } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { readSavedCart, writeSavedCart, type Mode } from "../cart-memory/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { CartPanel, useAddToCart, type AddLine } from "../shop-cart/index.ts";
import { useShopMode } from "../shop-shell/index.ts";
import { MenuBrowser } from "./MenuBrowser.tsx";
import { canOrder, findItem } from "./menuModel.ts";
import { OrderBar, type JustAdded } from "./OrderBar.tsx";
import { ReplaceCart } from "./ReplaceCart.tsx";
import { StoreIntro } from "./StoreIntro.tsx";
import "./styles/store.css";

function modesOf(store: PublicMenuResponse["store"]): readonly Mode[] {
  return [...(store.accepts_pickup ? ["PICKUP" as const] : []), ...(store.accepts_delivery ? ["DELIVERY" as const] : [])];
}

export function StoreView({ menu }: { readonly menu: PublicMenuResponse }) {
  const t = useT();
  const locale = useLocale();
  const [item, setItem] = useState<PublicItem | null>(null);
  const [clash, setClash] = useState<{ readonly line: AddLine; readonly current: string } | null>(null);
  const [added, setAdded] = useState<JustAdded | null>(null);
  const online = useOnline();
  const { mode } = useShopMode();
  const cart = useAddToCart({ slug: menu.store.slug, modes: modesOf(menu.store), prefer: mode });
  const problem = cart.problem ? t(cart.problem.key, cart.problem.minCents !== null ? { amount: formatCents(cart.problem.minCents, locale) } : {}) : null;

  const open = (next: PublicItem | null) => { if (next) cart.clear(); setItem(next); };
  /** True when the dish is in the cart. */
  const put = async (line: AddLine): Promise<boolean> => {
    if (!(await cart.add(line))) return false;
    const name = findItem(menu.categories, line.item_key)?.name ?? ""; // the restaurant's own name, as the cart and the receipt have it
    setAdded((last) => ({ name, n: (last?.n ?? 0) + 1 }));
    setItem(null);
    return true;
  };
  const add = (line: AddLine): Promise<boolean> => {
    const held = readSavedCart();
    if (!held || held.slug === menu.store.slug || held.count === 0) return put(line);
    setClash({ line, current: held.storeName }); // one order goes to one restaurant: ask first
    return Promise.resolve(false);
  };
  return (
    <main id="main" className="main st">
      <Link href="/" className="back-l"><Icon icon={ArrowLeft02Icon} className="i s" />{t("store.back")}</Link>
      <div className="st-cols">
        <div className="st-menu">
          {online ? null : <p className="st-note st-off" role="status"><Icon icon={OfflineIcon} className="i" /><span>{t("shop.errors.offline")}</span></p>}
          <StoreIntro store={menu.store} />
          {/* Said here where the order panel is not drawn; where it is, the panel says it. */}
          <p role="status" className="cx-sr st-said">{added ? t("shop.item.added", { name: added.name }) : ""}</p>
          <MenuBrowser menu={menu} orderable={canOrder(menu)} busy={cart.busy} problem={problem} item={clash ? null : item} onItem={open} onAdd={add} quickAdd />
        </div>
        <CartPanel />
      </div>
      <OrderBar slug={menu.store.slug} added={added} />
      {clash ? <ReplaceCart current={clash.current} onKeep={() => { setClash(null); setItem(null); }} onReplace={() => { writeSavedCart(null); setClash(null); void put(clash.line); }} /> : null}
    </main>
  );
}
