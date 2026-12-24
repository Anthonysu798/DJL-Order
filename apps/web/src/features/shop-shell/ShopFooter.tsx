// Bottom of every customer page. "For restaurants" leaves the customer site, so it is a full page load.
"use client";
import { useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import Link from "next/link";

const link = "inline-flex min-h-11 items-center rounded-sm text-sm text-ink-subtle transition-colors hover:text-ink hover:underline";
const PAGES = [["/help", "help"], ["/legal/terms", "terms"], ["/legal/privacy", "privacy"], ["/legal/refunds", "refunds"], ["/legal/accessibility", "accessibility"]] as const;

export function ShopFooter({ plain = false }: { readonly plain?: boolean }) {
  const t = useT();
  return (
    <footer className={plain ? "border-t border-line" : undefined}>
      <nav aria-label={t("shop.shell.footer")} className={cn("mx-auto flex w-full flex-wrap gap-x-6 px-4 py-6 sm:px-6", plain ? "max-w-[1040px]" : "max-w-[1200px] lg:px-8")}>
        {PAGES.map(([href, key]) => <Link key={key} href={href} className={link}>{t(`shop.shell.${key}`)}</Link>)}
        <a href="/sign-in?mode=signup" className={link}>{t("shop.shell.forRestaurants")}</a>
      </nav>
    </footer>
  );
}
