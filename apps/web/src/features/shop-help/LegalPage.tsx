// /legal/* (07 UX-010): readable on one column, clearly marked as a draft until a lawyer has reviewed it.
import type { MessageKey } from "@maple/i18n";
import { Notice } from "@maple/ui";
import { TitlePage } from "../plain-page/index.ts";

export const LEGAL_PAGES = {
  terms: ["seller", "platform", "price", "charge", "cancel", "delivery", "allergens", "assistants", "fairUse", "law"],
  privacy: ["collect", "assistants", "use", "share", "keep", "choices", "cookies", "contact"],
  refunds: ["before", "after", "wrong", "amount", "timing", "contact"],
  accessibility: ["goal", "how", "gaps", "contact"],
} as const;
export type LegalPageName = keyof typeof LEGAL_PAGES;
export const isLegalPage = (name: string): name is LegalPageName => Object.hasOwn(LEGAL_PAGES, name);

type T = (key: MessageKey, vars?: Record<string, string>) => string;

export function LegalPage({ t, page, email }: { readonly t: T; readonly page: LegalPageName; readonly email: string }) {
  return (
    <TitlePage title={t(`legal.${page}.title`)} lead={t(`legal.${page}.lead`)} note={<Notice tone="warning">{t("legal.draft")}</Notice>}>
      <div className="flex flex-col gap-8">
        {LEGAL_PAGES[page].map((s) => (
          <section key={s} aria-labelledby={`legal-${s}`}>
            <h2 id={`legal-${s}`} className="text-[17px] font-medium text-ink">{t(`legal.${page}.${s}.title` as MessageKey)}</h2>
            <p className="mt-1.5 max-w-[68ch] text-base break-words text-pretty text-ink-muted">{t(`legal.${page}.${s}.body` as MessageKey, { email })}</p>
          </section>
        ))}
      </div>
    </TitlePage>
  );
}
