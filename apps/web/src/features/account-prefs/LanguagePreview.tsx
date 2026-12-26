// The small app beside the language list: the real pages' own words in the language under the pointer (or the chosen
// one), so a person sees what they would get before choosing. A picture of the app, not a control: nothing in it acts.
"use client";
import { htmlLang, LOCALE_NAMES, textDirection, useT, type Locale } from "@maple/i18n";
import { Home01Icon, Icon, Invoice01Icon, Search01Icon, ShoppingBag01Icon, UserIcon } from "@maple/ui";
import { MachineDraftedNotice } from "../language-picker/index.ts";
import type { PreviewWords } from "./languageRows.ts";

export function LanguagePreview({ locale, words }: { readonly locale: Locale; readonly words: PreviewWords }) {
  const t = useT();
  return (
    <aside className="wb-card wb-pv" aria-label={t("lang.preview.label", { language: LOCALE_NAMES[locale] })}>
      <p className="wb-pv-h"><span>{t("lang.preview.title")}</span><span className="wb-tag g" lang={htmlLang(locale)}>{LOCALE_NAMES[locale]}</span></p>
      {/* keyed by language, so it fades in again each time the language shown changes */}
      <div key={locale} className="wb-pv-app" dir={textDirection(locale)} lang={htmlLang(locale)}>
        <div className="wb-pv-bar"><b dir="ltr">{words.brand}</b><span className="wb-pv-cart"><Icon icon={ShoppingBag01Icon} className="i" />{words.cart}</span></div>
        <div className="wb-pv-seg"><span className="on">{words.pickup}</span><span>{words.delivery}</span></div>
        <div className="wb-pv-btn">{words.again}</div>
        <div className="wb-pv-nav">
          <span><Icon icon={Home01Icon} className="i" />{words.home}</span>
          <span><Icon icon={Search01Icon} className="i" />{words.search}</span>
          <span><Icon icon={Invoice01Icon} className="i" />{words.orders}</span>
          <span><Icon icon={UserIcon} className="i" />{words.account}</span>
        </div>
      </div>
      <MachineDraftedNotice className="wb-pv-n" />
    </aside>
  );
}
