// Top of every customer page: name, language, cart. The cart count comes from this browser's saved cart.
"use client";
import { useT } from "@maple/i18n";
import { AccountIcon, Brand, Count, Icon, PickupIcon } from "@maple/ui";
import Link from "next/link";
import { useSavedCart } from "../cart-memory/index.ts";
import { LanguagePicker, MachineDraftedNotice } from "../language-picker/index.ts";

export function ShopHeader() {
  const t = useT();
  const count = useSavedCart()?.count ?? 0;
  return (
    <header>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-ink focus:px-4 focus:py-3 focus:text-bg">{t("shop.shell.skip")}</a>
      <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="inline-flex min-h-11 items-center rounded-sm"><Brand name={t("common.appName")} /></Link>
        <div className="flex items-center gap-1">
          <LanguagePicker />
          <Link href="/account" aria-label={t("account.title")} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm text-ink transition-colors hover:bg-accent-wash">
            <Icon icon={AccountIcon} size={20} />
          </Link>
          <Link href="/cart" aria-label={t("shop.shell.cartCount", { count })}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-sm px-2 text-[15px] text-ink transition-colors hover:bg-accent-wash sm:px-3">
            <Icon icon={PickupIcon} size={20} /><span className="hidden sm:inline">{t("shop.shell.cart")}</span>
            {count > 0 ? <Count tone="accent" value={count > 99 ? "99" : count} /> : null}
          </Link>
        </div>
      </div>
      <MachineDraftedNotice className="mx-auto w-full max-w-[1200px] px-4 pb-2 sm:px-6 lg:px-8" />
    </header>
  );
}
