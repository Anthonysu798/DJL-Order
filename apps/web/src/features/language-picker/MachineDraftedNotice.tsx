// Shown while the page is in a machine-drafted language (fr-CA, zh-Hant) until a professional review (07 §8, LEGAL-006).
"use client";
import { MACHINE_DRAFTED, useLocale, useT } from "@maple/i18n";

export function MachineDraftedNotice({ className = "" }: { readonly className?: string }) {
  const t = useT();
  const locale = useLocale();
  if (!MACHINE_DRAFTED.has(locale)) return null;
  return <p className={`text-xs text-ink-subtle ${className}`} role="note">{t("common.machineDrafted")}</p>;
}
