// /s/[slug] (07 UX-003, UX-004): the restaurant, its menu, and adding to the cart.
"use client";
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { useState } from "react";
import { readSavedCart, writeSavedCart, type Mode } from "../cart-memory/index.ts";
import { PLAIN_WIDTH } from "../plain-page/index.ts";
import { useAddToCart, type AddLine } from "../shop-cart/index.ts";
import { MenuBrowser } from "./MenuBrowser.tsx";
import { canOrder } from "./menuModel.ts";
import { ReplaceCart } from "./ReplaceCart.tsx";
import { StoreIntro } from "./StoreIntro.tsx";

function modesOf(store: PublicMenuResponse["store"]): readonly Mode[] {
  return [...(store.accepts_pickup ? ["PICKUP" as const] : []), ...(store.accepts_delivery ? ["DELIVERY" as const] : [])];
}

export function StoreView({ menu }: { readonly menu: PublicMenuResponse }) {
  const t = useT();
  const locale = useLocale();
  const [item, setItem] = useState<PublicItem | null>(null);
  const [clash, setClash] = useState<{ readonly line: AddLine; readonly current: string } | null>(null);
  const [added, setAdded] = useState("");
  const cart = useAddToCart({ slug: menu.store.slug, modes: modesOf(menu.store) });
  const problem = cart.problem ? t(cart.problem.key, cart.problem.minCents !== null ? { amount: formatCents(cart.problem.minCents, locale) } : {}) : null;

  const open = (next: PublicItem | null) => { if (next) cart.clear(); setItem(next); };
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
  return (
    <main id="main" className={`${PLAIN_WIDTH} flex-1 pb-36`}>
      <StoreIntro store={menu.store} />
      <p role="status" className="sr-only">{added}</p>
      <MenuBrowser menu={menu} orderable={canOrder(menu)} busy={cart.busy} problem={problem} item={clash ? null : item} onItem={open} onAdd={add} />
      {clash ? <ReplaceCart current={clash.current} onKeep={() => { setClash(null); setItem(null); }} onReplace={() => { writeSavedCart(null); setClash(null); void put(clash.line); }} /> : null}
    </main>
  );
}
