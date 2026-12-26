// /account/language: the four languages as rows, each written in itself. Choosing one saves at once, the same way the
// language control in the side rail does: the cookie first (a server action), then the account when someone is signed
// in; an address that starts with /fr or /zh would override the cookie, so that prefix is dropped. Works signed out.
"use client";
import { htmlLang, LOCALE_NAMES, LOCALES, MACHINE_DRAFTED, useLocale, useT, type Locale } from "@maple/i18n";
import { AlertCircleIcon, Icon, InformationCircleIcon, Tick02Icon } from "@maple/ui";
import { usePathname, useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { apiCall } from "../api/index.ts";
import { withoutLocalePrefix } from "../language-picker/index.ts";
import { setLocale } from "../preference-actions/index.ts";
import { useCustomer } from "../shop-shell/index.ts";
import { LanguagePreview } from "./LanguagePreview.tsx";
import { LANGUAGE_NAME, LANGUAGE_TILE, type LanguagePreviews } from "./languageRows.ts";
import "./styles/prefs.css";

/** Saving a choice. The mark moves at once and stays on the chosen row until the page comes back in another language.
 * Any change of the page's language settles it, so one made elsewhere (the side rail) is never mistaken for this one. */
function useLanguageChoice() {
  const locale = useLocale();
  const customer = useCustomer();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<Locale | null>(null); // chosen, and the page is not in it yet
  const [changedTo, setChangedTo] = useState<Locale | null>(null);
  const [failed, setFailed] = useState(false);
  const [seen, setSeen] = useState(locale);
  if (seen !== locale) { // the page came back in another language: adjust while rendering, not in an effect
    setSeen(locale);
    setChangedTo(picked === locale ? locale : null);
    setPicked(null);
  }
  const on = picked ?? locale;

  const choose = (next: Locale) => {
    if (next === on || pending) return;
    setPicked(next === locale ? null : next);
    setChangedTo(null);
    setFailed(false);
    start(async () => {
      try {
        await setLocale(next);
      } catch {
        setPicked(null); // nothing was saved: the mark goes back to the language the page is in
        setFailed(true);
        return;
      }
      // Nobody signed in has no account to write to. Not known yet: try, a refusal changes nothing (the cookie already applies).
      if (customer !== null) await apiCall("PUT", "/v1/auth/locale", { locale: next }).catch(() => undefined);
      const plain = withoutLocalePrefix(pathname);
      if (plain !== pathname) router.replace(`${plain}${window.location.search}`);
      router.refresh();
    });
  };
  return { locale, on, choose, failed, busy: pending || picked !== null, changed: changedTo === locale };
}

export function LanguagePane({ previews }: { readonly previews: LanguagePreviews }) {
  const t = useT();
  const heading = useId();
  const { locale, on, choose, failed, busy, changed } = useLanguageChoice();
  const [peek, setPeek] = useState<Locale | null>(null); // the row under the pointer or the keyboard
  const shown = peek ?? on;
  return (
    <section className="wb-sec" aria-labelledby={heading}>
      <h2 className="wb-sh" id={heading}>{t("lang.title")}</h2>
      <p className="wb-sl">{t("lang.lead")}</p>
      <div className="wb-lang">
        <div>
          <div className="wb-card" role="group" aria-labelledby={heading} aria-busy={busy || undefined}
            onMouseLeave={() => setPeek(null)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPeek(null); }}>
            {LOCALES.map((l) => (
              <button key={l} type="button" className={l === on ? "wb-row wb-lrow on" : "wb-row wb-lrow"} aria-pressed={l === on}
                onClick={() => choose(l)} onMouseEnter={() => setPeek(l)} onFocus={() => setPeek(l)}>
                <span className="wb-ic wb-lt" aria-hidden="true" lang={htmlLang(l)}>{LANGUAGE_TILE[l]}</span>
                <span className="wb-tx">
                  <b><span lang={htmlLang(l)}>{LOCALE_NAMES[l]}</span>{MACHINE_DRAFTED.has(l) ? <span className="wb-tag g">{t("lang.draft")}</span> : null}</b>
                  <span>{t(LANGUAGE_NAME[l])}</span>
                </span>
                <span className="wb-rd" aria-hidden="true" />
              </button>
            ))}
          </div>
          <p className="wb-foot"><Icon icon={InformationCircleIcon} className="i s" /><span>{t("lang.currency")}</span></p>
          <div className="wb-st" aria-live="polite">
            {failed ? <p className="no"><Icon icon={AlertCircleIcon} className="i s" />{t("lang.failed")}</p>
              : changed ? <p className="ok"><Icon icon={Tick02Icon} className="i s" />{t("common.languageChanged", { language: LOCALE_NAMES[locale] })}</p> : null}
          </div>
        </div>
        <LanguagePreview locale={shown} words={previews[shown]} />
      </div>
    </section>
  );
}
