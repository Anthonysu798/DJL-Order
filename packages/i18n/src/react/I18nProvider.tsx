// React binding: one provider per page tree; components call useT() / useLocale(). The provider receives the active
// locale's flat messages from the server (messagesFor), so the browser never downloads other languages (M8 A1).
// This module must not import catalogs.
"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "../locale/index.ts";
import type { MessageKey } from "../messages/index.ts"; // type only: erased, no catalog in the bundle
import { createTranslator, type FlatMessages, type Translate } from "../translate/index.ts";

interface I18nValue {
  readonly locale: Locale;
  readonly t: Translate<MessageKey>;
}

interface ProviderProps {
  readonly locale: Locale;
  readonly messages: FlatMessages;
  /** en-XA pseudo-localization for QA (never on in production). */
  readonly pseudo?: boolean;
  readonly children: ReactNode;
}

const I18nContext = createContext<I18nValue | null>(null);
const NO_MESSAGES: FlatMessages = Object.freeze({});
// Outside a provider (isolated stories) keys render as themselves: visible, never a crash, no catalog in the bundle.
const ORPHAN: I18nValue = { locale: DEFAULT_LOCALE, t: createTranslator<MessageKey>(NO_MESSAGES, DEFAULT_LOCALE) };

export function I18nProvider({ locale, messages, pseudo = false, children }: ProviderProps) {
  const value = useMemo(() => ({ locale, t: createTranslator<MessageKey>(messages, locale, { pseudo }) }), [locale, messages, pseudo]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/**
 * Words in a language the site has no catalog for, over part of a page (restaurant setup). A key the overlay holds is said in
 * that language, with its own plural rules; every other key, and all dates and money, stay in the site's language.
 */
export function I18nOverlay({ language, messages, children }: { readonly language: string; readonly messages: FlatMessages; readonly children: ReactNode }) {
  const parent = useI18n();
  const value = useMemo<I18nValue>(() => {
    const own = createTranslator<MessageKey>(messages, language);
    return { locale: parent.locale, t: (key, vars) => (Object.hasOwn(messages, key) ? own(key, vars) : parent.t(key, vars)) };
  }, [language, messages, parent]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function useI18n(): I18nValue {
  return useContext(I18nContext) ?? ORPHAN;
}

export function useT(): Translate<MessageKey> {
  return useI18n().t;
}

export function useLocale(): Locale {
  return useI18n().locale;
}
