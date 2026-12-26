// /legal/* (07 UX-010): readable on one column, clearly marked as a draft until a lawyer has reviewed it. On a wide
// window the list of its sections stays beside the text.
import type { MessageKey } from "@maple/i18n";
import type { ShownTerms } from "@maple/i18n/server";
import { PlainNote, TitlePage } from "../plain-page/index.ts";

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
  const titleOf = (s: string) => t(`legal.${page}.${s}.title` as MessageKey);
  const note = (
    <>
      {versioned && !older ? <p className="pp-tags"><span className="wb-tag g">{today("legal.version", { version: terms.version })}</span></p> : null}
      {older ? <PlainNote>{older}</PlainNote> : null}
      <PlainNote tone="warning">{t("legal.draft")}</PlainNote>
    </>
  );
  const sections = (
    <nav className="pp-toc" aria-labelledby="legal-sections">
      <h2 id="legal-sections">{today("plainPages.onThisPage")}</h2>
      <ul>{LEGAL_PAGES[page].map((s) => <li key={s}><a href={`#legal-${s}`}>{titleOf(s)}</a></li>)}</ul>
    </nav>
  );
  return (
    <TitlePage title={t(`legal.${page}.title`)} lead={t(`legal.${page}.lead`)} note={note} side={sections}>
      <div className="pp-doc">
        {LEGAL_PAGES[page].map((s) => (
          <section key={s} id={`legal-${s}`} aria-labelledby={`legal-${s}-title`}>
            <h2 id={`legal-${s}-title`}>{titleOf(s)}</h2>
            <p>{t(`legal.${page}.${s}.body` as MessageKey, { email })}</p>
          </section>
        ))}
      </div>
    </TitlePage>
  );
}
