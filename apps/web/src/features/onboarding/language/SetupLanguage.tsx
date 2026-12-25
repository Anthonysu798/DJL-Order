// The language of restaurant setup. The site's four languages change the whole site, as its own picker does. The other 28
// are first drafts of the setup words only (@maple/i18n/setup-words): they are laid over this page, loaded when somebody picks
// one, and remembered on this device. Nothing about the choice is sent anywhere.
"use client";
import { htmlLang, I18nOverlay, isLocale, textDirection, useLocale, type FlatMessages } from "@maple/i18n";
import { hasSetupWords, loadSetupWords, SETUP_RTL } from "@maple/i18n/setup-words";
import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { apiCall } from "../../api/index.ts";
import { setLocale } from "../../preference-actions/index.ts";

interface SetupLanguageValue {
  /** The site's language, or the draft language laid over it. */
  readonly code: string;
  readonly lang: string;
  readonly dir: "ltr" | "rtl";
  /** Only the setup words are in this language. */
  readonly draft: boolean;
  readonly pending: boolean;
  readonly choose: (code: string) => void;
}

const KEY = "maple.setup.language";
const NONE: FlatMessages = Object.freeze({});
const Context = createContext<SetupLanguageValue | null>(null);

const remember = (code: string | null) => {
  try { if (code) window.localStorage.setItem(KEY, code); else window.localStorage.removeItem(KEY); } catch { /* storage blocked: the choice lasts for this visit */ }
};

export function SetupLanguage({ children }: { readonly children: ReactNode }) {
  const locale = useLocale();
  const router = useRouter();
  const [draft, setDraft] = useState<{ readonly code: string; readonly messages: FlatMessages } | null>(null);
  const [pending, start] = useTransition();

  const show = useCallback((code: string) => {
    void loadSetupWords(code).then((messages) => { if (messages) setDraft({ code, messages }); }, () => undefined); // offline: stay in the site's language
  }, []);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(KEY); } catch { /* storage blocked */ }
    if (saved && hasSetupWords(saved)) show(saved);
  }, [show]);

  const choose = useCallback((code: string) => {
    if (!isLocale(code)) { if (hasSetupWords(code)) { remember(code); show(code); } return; }
    remember(null);
    setDraft(null);
    if (code === locale) return;
    start(async () => {
      await setLocale(code);
      await apiCall("PUT", "/v1/auth/locale", { locale: code }).catch(() => undefined); // the cookie already applies
      router.refresh();
    });
  }, [locale, router, show]);

  const value = useMemo<SetupLanguageValue>(() => ({
    code: draft?.code ?? locale, lang: draft?.code ?? htmlLang(locale), dir: draft ? (SETUP_RTL.has(draft.code) ? "rtl" : "ltr") : textDirection(locale),
    draft: draft !== null, pending, choose,
  }), [draft, locale, pending, choose]);

  // Always the same tree, so picking a language never remounts the step somebody is filling in.
  return <I18nOverlay language={draft?.code ?? locale} messages={draft?.messages ?? NONE}><Context value={value}>{children}</Context></I18nOverlay>;
}

export function useSetupLanguage(): SetupLanguageValue {
  const value = use(Context);
  if (!value) throw new Error("useSetupLanguage needs a SetupLanguage");
  return value;
}
