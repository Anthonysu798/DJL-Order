// Top of every customer page: name, language, cart. The cart count comes from this browser's saved cart. `plain` is the
// bar of the payment pages: full width, one thin line under it (docs/DESIGN.md).
"use client";
import { useT } from "@maple/i18n";
import { AccountIcon, Brand, cn, Count, Icon, PickupIcon } from "@maple/ui";
import Link from "next/link";
import { useSavedCart } from "../cart-memory/index.ts";
import { LanguagePicker, MachineDraftedNotice } from "../language-picker/index.ts";

const LOOK = {
  floating: {
    header: "px-2 pt-2 sm:px-4 sm:pt-4", width: "max-w-[1200px]", key: "m-press rounded-full",
    bar: "m-glass rounded-full border border-line py-1.5 pr-2 pl-5 shadow-card sm:pl-7", cart: "bg-ink px-3 font-medium text-bg hover:opacity-90 sm:px-4",
  },
  plain: {
    header: "border-b border-line", width: "max-w-[1040px]", key: "rounded-sm transition-colors duration-150",
    bar: "min-h-16 px-4 sm:px-6", cart: "-mr-3 px-3 text-ink hover:bg-sunken",
  },
} as const;

export function ShopHeader({ plain = false }: { readonly plain?: boolean }) {
  const t = useT();
  const count = useSavedCart()?.count ?? 0;
  const look = LOOK[plain ? "plain" : "floating"];
  return (
    <header className={look.header}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-3 focus:text-bg">{t("shop.shell.skip")}</a>
      <div className={cn("mx-auto flex w-full items-center justify-between gap-3", look.width, look.bar)}>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-sm"><Brand name={t("common.appName")} /></Link>
        <div className="flex items-center gap-1">
          <LanguagePicker />
          <Link href="/account" aria-label={t("account.title")} className={cn("inline-flex min-h-11 min-w-11 items-center justify-center text-ink hover:bg-[color-mix(in_srgb,var(--m-ink)_7%,transparent)]", look.key)}>
            <Icon icon={AccountIcon} size={20} />
          </Link>
          <Link href="/cart" aria-label={t("shop.shell.cartCount", { count })}
            className={cn("inline-flex min-h-11 min-w-11 items-center justify-center gap-2 text-[15px]", look.key, look.cart)}>
            <Icon icon={PickupIcon} size={20} /><span className="hidden sm:inline">{t("shop.shell.cart")}</span>
            {count > 0 ? <Count tone="accent" value={count > 99 ? "99" : count} /> : null}
          </Link>
        </div>
      </div>
      <MachineDraftedNotice className={cn("mx-auto w-full px-4 pt-2 sm:px-6", look.width, plain && "pt-0 pb-3")} />
    </header>
  );
}
