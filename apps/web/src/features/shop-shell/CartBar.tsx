// "View cart" sits at the bottom while a cart has something in it, so the way to pay is always one tap away.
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
    <div className="m-arrive fixed inset-x-0 bottom-0 z-30 bg-bg px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <Link href="/cart" className="mx-auto flex min-h-14 w-full max-w-[720px] items-center justify-between gap-4 rounded-md bg-accent px-5 text-on-accent transition-colors hover:bg-accent-hover">
        <span className="min-w-0"><span className="block text-base font-medium">{t("shop.bar.view")}</span><span className="block truncate text-sm opacity-85">{cart.storeName} · {t("shop.bar.items", { count: cart.count })}</span></span>
        <span className="m-tnum shrink-0 font-display text-xl font-medium">{formatCents(cart.subtotalCents, locale)}</span>
      </Link>
    </div>
  );
}
