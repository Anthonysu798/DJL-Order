// Names of a whole option group in one language at a time: the group first, then its options in order.
"use client";
import { LOCALE_NAMES, LOCALES, useLocale, useT, type Locale } from "@maple/i18n";
import { Field } from "@maple/ui";
import { useId, useState } from "react";
import type { Names } from "./nameTranslations.ts";
import { countNames } from "./nameTranslations.ts";
import { TranslationFold } from "./TranslationFields.tsx";

interface Entry { readonly id: string; readonly name: string; readonly names: Names }
interface Props { readonly entries: readonly Entry[]; readonly onChange: (id: string, names: Names) => void }

export function GroupTranslations({ entries, onChange }: Props) {
  const t = useT();
  const mine = useLocale();
  const id = useId();
  const [language, setLanguage] = useState<Locale>(() => (mine === "en-CA" ? "fr-CA" : mine));
  return (
    <TranslationFold count={entries.reduce((n, e) => n + countNames(e.names), 0)}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium text-ink">{t("common.language")}</label>
        <select id={id} value={language} onChange={(e) => setLanguage(LOCALES.find((l) => l === e.target.value) ?? language)}
          className="min-h-11 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          {LOCALES.map((l) => <option key={l} value={l} lang={l}>{LOCALE_NAMES[l]}</option>)}
        </select>
      </div>
      {entries.map((e) => (
        <Field key={`${language}-${e.id}`} lang={language} label={e.name} maxLength={120} value={e.names[language] ?? ""}
          onChange={(x) => onChange(e.id, { ...e.names, [language]: x.target.value })} />
      ))}
    </TranslationFold>
  );
}
