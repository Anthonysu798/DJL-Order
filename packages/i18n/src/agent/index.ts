// @maple/i18n/agent — the slice the MCP widgets need (06 §8): only the `agent` namespace in each locale, so a widget
// bundle does not carry the dashboard's catalogs (M6 widget budget). Same translator, same keys (`agent.*`).
"use client";
import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import { AGENT_CATALOGS, type AgentCatalog } from "../messages/index.ts";
import { DEFAULT_LOCALE, type Locale } from "../locale/index.ts";
import { createTranslator, flattenCatalog, type Leaves, type Translate } from "../translate/index.ts";

export type AgentMessageKey = Leaves<AgentCatalog>;

export function getAgentTranslator(locale: Locale): Translate<AgentMessageKey> {
  const messages = { ...flattenCatalog(AGENT_CATALOGS[DEFAULT_LOCALE]), ...flattenCatalog(AGENT_CATALOGS[locale]) };
  return createTranslator<AgentMessageKey>(messages, locale);
}

interface Value { readonly locale: Locale; readonly t: Translate<AgentMessageKey> }
const Ctx = createContext<Value | null>(null);

export function I18nProvider({ locale, children }: { readonly locale: Locale; readonly children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: getAgentTranslator(locale) }), [locale]);
  return createElement(Ctx.Provider, { value }, children);
}

function useAgentI18n(): Value {
  return useContext(Ctx) ?? { locale: DEFAULT_LOCALE, t: getAgentTranslator(DEFAULT_LOCALE) };
}

export const useT = (): Translate<AgentMessageKey> => useAgentI18n().t;
export const useLocale = (): Locale => useAgentI18n().locale;
export { DEFAULT_LOCALE, htmlLang, isLocale, LOCALES, negotiateLocale, type Locale } from "../locale/index.ts";
export { formatCents, formatClock, formatCount, formatDay, formatElapsed, formatList, formatPercent } from "../format/index.ts";

/** A store's cuisine tag we have a name for (`agent.cuisine.*`); imported menus may bring others. */
export const isCuisine = (tag: string): tag is keyof AgentCatalog["agent"]["cuisine"] => Object.hasOwn(AGENT_CATALOGS[DEFAULT_LOCALE].agent.cuisine, tag);
