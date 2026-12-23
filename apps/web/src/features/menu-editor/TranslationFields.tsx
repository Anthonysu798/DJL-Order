// "Names in other languages": one name in every language (item, category). Folded away, because many menus need none.
"use client";
import { LOCALE_NAMES, LOCALES, useT } from "@maple/i18n";
import { Field } from "@maple/ui";
import type { ReactNode } from "react";
import { countNames, type Names } from "./nameTranslations.ts";

export function TranslationFold({ count, children }: { readonly count: number; readonly children: ReactNode }) {
  const t = useT();
  return (
    <details className="group rounded-sm border border-line" open={count > 0 ? true : undefined}>
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-ink hover:bg-sunken">{t("menu.names.title")}</summary>
      <div className="flex flex-col gap-3 border-t border-line p-3">
        <p className="text-sm text-ink-subtle">{t("menu.names.hint")}</p>
        {children}
      </div>
    </details>
  );
}

export function TranslationFields({ names, onChange }: { readonly names: Names; readonly onChange: (names: Names) => void }) {
  return (
    <TranslationFold count={countNames(names)}>
      <div className="grid gap-3 sm:grid-cols-2">
        {LOCALES.map((l) => (
          <Field key={l} lang={l} label={<span lang={l}>{LOCALE_NAMES[l]}</span>} maxLength={120} value={names[l] ?? ""}
            onChange={(e) => onChange({ ...names, [l]: e.target.value })} />
        ))}
      </div>
    </TranslationFold>
  );
}
