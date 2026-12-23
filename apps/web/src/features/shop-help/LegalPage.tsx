// /legal/* (07 UX-010): readable on one column, clearly marked as a draft until a lawyer has reviewed it.
import type { MessageKey } from "@maple/i18n";
import { Banner } from "@maple/ui";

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
    <main id="main" className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-8 px-4 py-10 sm:px-6 lg:py-14">
      <div>
        <h1 className="font-display text-[40px] leading-[1.03] font-medium tracking-[-0.025em] text-balance text-ink sm:text-[60px]">{t(`legal.${page}.title`)}</h1>
        <p className="mt-2 text-lg text-ink-muted">{t(`legal.${page}.lead`)}</p>
      </div>
      <Banner tone="warning">{t("legal.draft")}</Banner>
      <div className="m-card flex flex-col gap-8 p-6 sm:p-10">
        {LEGAL_PAGES[page].map((s) => (
          <section key={s} aria-labelledby={`legal-${s}`}>
            <h2 id={`legal-${s}`} className="font-display text-[21px] font-medium text-ink">{t(`legal.${page}.${s}.title` as MessageKey)}</h2>
            <p className="mt-1.5 max-w-[68ch] text-base break-words text-ink-muted">{t(`legal.${page}.${s}.body` as MessageKey, { email })}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
