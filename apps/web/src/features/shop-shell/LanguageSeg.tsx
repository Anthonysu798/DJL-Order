// Language, as the small row of buttons in the rail: each language by its short name, read out by its full name in
// itself. Saving works as in the language-picker feature: the cookie first (a server action), then the account when
// signed in; an address that starts with /fr or /zh would override the cookie, so that prefix is dropped.
"use client";
import { htmlLang, LOCALE_NAMES, LOCALES, useLocale, useT, type Locale } from "@maple/i18n";
import { Globe02Icon, Icon } from "@maple/ui";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { apiCall } from "../api/index.ts";
import { withoutLocalePrefix } from "../language-picker/index.ts";
import { setLocale } from "../preference-actions/index.ts";

/** Short names, not words to translate: each is the language's own abbreviation. */
const SHORT: Readonly<Record<Locale, string>> = { "en-CA": "EN", "fr-CA": "FR", "zh-Hans": "简", "zh-Hant": "繁" };

export function LanguageSeg({ signedIn }: { readonly signedIn: boolean }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [announce, setAnnounce] = useState("");

  const choose = (next: Locale) => {
    if (next === locale) return;
    start(async () => {
      await setLocale(next);
      if (signedIn) await apiCall("PUT", "/v1/auth/locale", { locale: next }).catch(() => undefined); // the cookie already applies
      const plain = withoutLocalePrefix(pathname);
      if (plain !== pathname) router.replace(`${plain}${window.location.search}`);
      router.refresh();
      setAnnounce(t("common.languageChanged", { language: LOCALE_NAMES[next] }));
    });
  };

  return (
    <div className="lang" role="group" aria-label={t("common.language")}>
      <Icon icon={Globe02Icon} className="i" />
      <span className="t">{t("common.language")}</span>
      <span className="lang-seg" aria-busy={pending || undefined}>
        {LOCALES.map((l) => (
          <button key={l} type="button" lang={htmlLang(l)} className={l === locale ? "lang-b on" : "lang-b"} aria-pressed={l === locale} aria-label={LOCALE_NAMES[l]} onClick={() => choose(l)}>{SHORT[l]}</button>
        ))}
      </span>
      <span role="status" aria-live="polite" className="cx-sr">{announce}</span>
    </div>
  );
}
