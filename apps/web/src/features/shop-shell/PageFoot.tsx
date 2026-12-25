// What sits under and around the page: the site links at its foot (help, the legal pages, the way to the page for
// restaurants) and, on a phone, the four tabs. "For restaurants" leaves the customer site, so it is a full page load.
// Below the width where the rail goes away, the language is chosen here.
"use client";
import { useT } from "@maple/i18n";
import { Icon } from "@maple/ui";
import Link from "next/link";
import { LanguagePicker, MachineDraftedNotice } from "../language-picker/index.ts";
import { TABS, type TabKey } from "./shellNav.ts";

const PAGES = [["/help", "help"], ["/legal/terms", "terms"], ["/legal/privacy", "privacy"], ["/legal/refunds", "refunds"], ["/legal/accessibility", "accessibility"]] as const;

/** `base`: "" or the language this address starts with ("/fr"), which the links keep. */
export function PageFoot({ base, signedIn }: { readonly base: string; readonly signedIn: boolean }) {
  const t = useT();
  return (
    <footer className="ft">
      <nav className="ft-links" aria-label={t("shop.shell.footer")}>
        {PAGES.map(([href, key]) => <Link key={key} href={`${base}${href}`}>{t(`shop.shell.${key}`)}</Link>)}
        <a href={`${base}/restaurants`}>{t("shop.shell.forRestaurants")}</a>
      </nav>
      <div className="ft-lang"><LanguagePicker signedIn={signedIn} /></div>
      <MachineDraftedNotice className="ft-note" />
    </footer>
  );
}

export function PhoneTabs({ current }: { readonly current: TabKey | null }) {
  const t = useT();
  return (
    <nav className="tabs" aria-label={t("shop.shell.main")}>
      {TABS.map((tab) => (
        <Link key={tab.key} className={tab.key === current ? "tab on" : "tab"} href={tab.href} aria-current={tab.key === current ? "page" : undefined}>
          <Icon icon={tab.icon} className="i" />{t(tab.label)}
        </Link>
      ))}
    </nav>
  );
}
