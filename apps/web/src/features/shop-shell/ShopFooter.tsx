// Bottom of every customer page. "For restaurants" leaves the customer site, so it is a full page load.
"use client";
import { useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import Link from "next/link";
import { PLAIN_WIDTH } from "../plain-page/index.ts";

const link = "inline-flex min-h-11 items-center rounded-sm text-sm text-ink-subtle transition-colors duration-150 hover:text-ink hover:underline";
const PAGES = [["/help", "help"], ["/legal/terms", "terms"], ["/legal/privacy", "privacy"], ["/legal/refunds", "refunds"], ["/legal/accessibility", "accessibility"]] as const;

/** `base`: "" or the language this address starts with, "/fr", which the links keep. */
export function ShopFooter({ base = "" }: { readonly base?: string }) {
  const t = useT();
  return (
    <footer className="border-t border-line">
      <nav aria-label={t("shop.shell.footer")} className={cn(PLAIN_WIDTH, "flex flex-wrap gap-x-6 py-4 sm:py-6")}>
        {PAGES.map(([href, key]) => <Link key={key} href={`${base}${href}`} className={link}>{t(`shop.shell.${key}`)}</Link>)}
        <a href={`${base}/restaurants`} className={cn(link, "sm:ml-auto")}>{t("shop.shell.forRestaurants")}</a>
      </nav>
    </footer>
  );
}
