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
    <div className="m-arrive pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
      <Link href="/cart" className="mx-auto flex m-heat m-press pointer-events-auto min-h-16 w-full max-w-[560px] items-center justify-between gap-4 rounded-full px-7">
        <span className="min-w-0"><span className="block text-base font-medium">{t("shop.bar.view")}</span><span className="block truncate text-sm">{cart.storeName} · {t("shop.bar.items", { count: cart.count })}</span></span>
        <span className="m-figure shrink-0 text-[28px]">{formatCents(cart.subtotalCents, locale)}</span>
      </Link>
    </div>
  );
}
