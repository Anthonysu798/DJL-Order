// "View cart" stays at the bottom of the window while a cart has something in it, so the way to pay is one tap away
// (on a phone the top bar, with its cart button, scrolls off). Rendered by a page after its <main>, inside CustomerShell.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import Link from "next/link";
import { useSavedCart } from "../cart-memory/index.ts";

export function CartBar() {
  const t = useT();
  const locale = useLocale();
  const cart = useSavedCart();
  if (!cart || cart.count === 0) return null;
  return (
    <div className="cartbar">
      <Link href="/cart">
        <span className="cartbar-t"><b>{t("shop.bar.view")}</b><small>{cart.storeName} · {t("shop.bar.items", { count: cart.count })}</small></span>
        <span className="amt">{formatCents(cart.subtotalCents, locale)}</span>
      </Link>
    </div>
  );
}
