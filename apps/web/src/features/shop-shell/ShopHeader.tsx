// Top of every customer page: name, where to go, language, account, cart. One full-width black bar
// (docs/DESIGN.md, "Customer site"). The cart count comes from this browser's saved cart.
"use client";
import { useT } from "@maple/i18n";
import { AccountIcon, Brand, cn, Count, Icon, PickupIcon } from "@maple/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSavedCart } from "../cart-memory/index.ts";
import { LanguagePicker, MachineDraftedNotice } from "../language-picker/index.ts";
import { PLAIN_WIDTH } from "../plain-page/index.ts";

const key = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm text-[15px] text-ink transition-colors duration-150 hover:bg-sunken";
const PLACES = [["/search", "shop.search.title"], ["/help", "shop.shell.help"]] as const;

export function ShopHeader() {
  const t = useT();
  const here = usePathname();
  const count = useSavedCart()?.count ?? 0;
  return (
    <header>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-4 focus:py-3 focus:text-ink">{t("shop.shell.skip")}</a>
      <div className="m-topbar">
        <div className={cn(PLAIN_WIDTH, "flex min-h-16 items-center gap-1")}>
          <Link href="/" className="mr-auto inline-flex min-h-11 shrink-0 items-center rounded-sm whitespace-nowrap md:mr-6"><Brand name={t("common.appName")} /></Link>
          <nav aria-label={t("shop.shell.main")} className="mr-auto hidden md:flex">
            {PLACES.map(([href, name]) => (
              <Link key={href} href={href} aria-current={here === href ? "page" : undefined} className={cn(key, "px-3", here === href ? "font-medium" : "text-ink-muted hover:text-ink")}>{t(name)}</Link>
            ))}
          </nav>
          <LanguagePicker />
          <Link href="/account" aria-label={t("account.title")} className={key}><Icon icon={AccountIcon} size={20} /></Link>
          <Link href="/cart" aria-label={t("shop.shell.cartCount", { count })} className={cn(key, "relative -mr-3 gap-2 px-3")}>
            <Icon icon={PickupIcon} size={20} /><span className="hidden sm:inline">{t("shop.shell.cart")}</span>
            {count > 0 ? <Count tone="accent" value={count > 99 ? "99" : count} className="absolute top-0 right-0 sm:static" /> : null}
          </Link>
        </div>
      </div>
      <MachineDraftedNotice className={cn(PLAIN_WIDTH, "pt-3")} />
    </header>
  );
}
