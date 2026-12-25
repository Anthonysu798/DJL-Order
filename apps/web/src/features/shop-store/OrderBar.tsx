// Where the order panel has no room (a phone, a narrow window): a bar that stays at the bottom of the menu with how many
// dishes are in the order and what they come to so far, and leads to the order. It shows this browser's saved cart, so
// the figures are the server's last answer; the order page asks again. Nothing in the order, no bar.
"use client";
import { formatCents, formatCount, useLocale, useT } from "@maple/i18n";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSavedCart } from "../cart-memory/index.ts";
import { BasketMark } from "./BasketMark.tsx";

/** The dish that just went in; `n` goes up with every dish so the same one twice still shows. */
export interface JustAdded { readonly name: string; readonly n: number }
const SAID_MS = 2200;

export function OrderBar({ slug, added }: { readonly slug: string; readonly added: JustAdded | null }) {
  const t = useT();
  const locale = useLocale();
  const cart = useSavedCart();
  const [said, setSaid] = useState(0);
  const n = added?.n ?? 0;
  useEffect(() => {
    if (n === 0) return;
    const id = setTimeout(() => setSaid(n), SAID_MS);
    return () => clearTimeout(id);
  }, [n]);
  if (!cart || cart.count === 0) return null;
  return (
    <div className="st-obar">
      {/* The page says it once for screen readers (StoreView); this line is for the eye. */}
      {added && said !== n ? <p className="st-added" aria-hidden="true"><BasketMark hop={n} />{t("store.menu.added", { name: added.name })}</p> : null}
      <Link href="/cart" className="btn k lg press">
        <span className="st-obar-l">
          <span key={cart.count} className="count bump" aria-hidden="true">{formatCount(cart.count, locale)}</span>
          <span>{cart.slug === slug ? t("store.bar.view") : t("store.bar.viewFrom", { store: cart.storeName })}</span>
          <span className="cx-sr">{t("shop.bar.items", { count: cart.count })}</span>
        </span>
        <span>{formatCents(cart.subtotalCents, locale)}</span>
      </Link>
    </div>
  );
}
