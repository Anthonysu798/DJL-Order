// Bottom of every customer page. "For restaurants" leaves the customer site, so it is a full page load.
"use client";
import { useT } from "@maple/i18n";
import Link from "next/link";

const link = "inline-flex min-h-11 items-center rounded-sm text-sm text-ink-subtle transition-colors hover:text-ink hover:underline";
const PAGES = [["/help", "help"], ["/legal/terms", "terms"], ["/legal/privacy", "privacy"], ["/legal/refunds", "refunds"], ["/legal/accessibility", "accessibility"]] as const;

/** `base`: "" or the language this address starts with, "/fr", which the links keep. */
export function ShopFooter({ base = "" }: { readonly base?: string }) {
  const t = useT();
  return (
    <footer>
      <nav aria-label={t("shop.shell.footer")} className="mx-auto flex w-full max-w-[1200px] flex-wrap gap-x-6 px-4 py-6 sm:px-6 lg:px-8">
        {PAGES.map(([href, key]) => <Link key={key} href={`${base}${href}`} className={link}>{t(`shop.shell.${key}`)}</Link>)}
        <a href={`${base}/restaurants`} className={link}>{t("shop.shell.forRestaurants")}</a>
      </nav>
    </footer>
  );
}
