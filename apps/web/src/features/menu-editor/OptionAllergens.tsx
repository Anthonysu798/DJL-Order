// The allergens of one option (S3): the answer in one line, opened to change it. "Not sure" stands there until somebody
// answers, so a topping nobody looked at is never taken for a safe one.
"use client";
import type { MenuOptionWire } from "@maple/contracts";
import { formatList, useLocale, useT } from "@maple/i18n";
import { AllergenField } from "./AllergenField.tsx";

interface Props { readonly name: string; readonly value: MenuOptionWire["allergens"]; readonly onChange: (v: MenuOptionWire["allergens"]) => void }

export function OptionAllergens({ name, value, onChange }: Props) {
  const t = useT();
  const locale = useLocale();
  const answer = value === null ? t("menu.editor.allergensUnknown") : value.length === 0 ? t("menu.editor.allergensNone")
    : formatList(value.map((a) => t(`menu.allergen.${a}`)), locale);
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm break-words text-ink-muted hover:text-ink">
        <span className="underline decoration-line-strong underline-offset-4">{t("menu.library.allergens", { answer })}</span><span className="sr-only"> ({name})</span>
      </summary>
      <div className="pb-3"><AllergenField legend={t("menu.library.allergensFor", { name })} value={value} onChange={onChange} /></div>
    </details>
  );
}
