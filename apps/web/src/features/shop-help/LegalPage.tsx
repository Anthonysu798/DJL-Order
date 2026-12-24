// /legal/* (07 UX-010): readable on one column, clearly marked as a draft until a lawyer has reviewed it.
import type { MessageKey } from "@maple/i18n";
import type { ShownTerms } from "@maple/i18n/server";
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

interface Props { readonly t: T; readonly page: LegalPageName; readonly email: string; readonly terms: ShownTerms }

/** What a customer agrees to at Pay has versions: the terms and the refund rules. The other pages are always today's. */
const VERSIONED: ReadonlySet<LegalPageName> = new Set(["terms", "refunds"]);

export function LegalPage({ t: today, page, email, terms }: Props) {
  const versioned = VERSIONED.has(page);
  const t: T = versioned ? terms.t : today;
  const older = !versioned || terms.state === "CURRENT" ? null : today(terms.state === "OLDER" ? "legal.older" : "legal.olderGone", { version: terms.version });
  return (
    <TitlePage title={t(`legal.${page}.title`)} lead={t(`legal.${page}.lead`)} note={<div className="flex flex-col gap-3">{older ? <Notice tone="info">{older}</Notice> : null}<Notice tone="warning">{t("legal.draft")}</Notice></div>}
      aside={versioned && !older ? <p className="text-sm text-ink-subtle">{today("legal.version", { version: terms.version })}</p> : undefined}>
      <div className="flex flex-col gap-8">
        {LEGAL_PAGES[page].map((s) => (
          <section key={s} aria-labelledby={`legal-${s}`}>
            <h2 id={`legal-${s}`} className="text-xl font-bold text-ink">{t(`legal.${page}.${s}.title` as MessageKey)}</h2>
            <p className="mt-1.5 max-w-[68ch] text-base break-words text-pretty text-ink-muted">{t(`legal.${page}.${s}.body` as MessageKey, { email })}</p>
          </section>
        ))}
      </div>
    </TitlePage>
  );
}
