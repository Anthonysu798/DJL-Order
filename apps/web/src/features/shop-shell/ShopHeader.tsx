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
    <header className="px-2 pt-2 sm:px-4 sm:pt-4">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-3 focus:text-bg">{t("shop.shell.skip")}</a>
      <div className="m-glass mx-auto flex w-full max-w-[1200px] items-center justify-between gap-3 rounded-full border border-line py-1.5 pr-2 pl-5 shadow-card sm:pl-7">
        <Link href="/" className="inline-flex min-h-11 items-center rounded-sm"><Brand name={t("common.appName")} /></Link>
        <div className="flex items-center gap-1">
          <LanguagePicker />
          <Link href="/account" aria-label={t("account.title")} className="inline-flex m-press min-h-11 min-w-11 items-center justify-center rounded-full text-ink hover:bg-[color-mix(in_srgb,var(--m-ink)_7%,transparent)]">
            <Icon icon={AccountIcon} size={20} />
          </Link>
          <Link href="/cart" aria-label={t("shop.shell.cartCount", { count })}
            className="inline-flex m-press min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-ink px-3 text-[15px] font-medium text-bg hover:opacity-90 sm:px-4">
            <Icon icon={PickupIcon} size={20} /><span className="hidden sm:inline">{t("shop.shell.cart")}</span>
            {count > 0 ? <Count tone="accent" value={count > 99 ? "99" : count} /> : null}
          </Link>
        </div>
      </div>
      <MachineDraftedNotice className="mx-auto w-full max-w-[1200px] px-4 pt-2 sm:px-6" />
    </header>
  );
}
