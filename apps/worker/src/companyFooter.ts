// Who is writing (CASL, LEGAL-002): every email ends with the company's legal name, its mailing address and where to reach it.
import type { RenderNotification, RenderReceipt } from "@maple/core";
import { getTranslator, type Locale } from "@maple/i18n/server";

export interface Company { readonly legalName: string; readonly address: string; readonly email: string }

export function companyLine(company: Company | null, locale: Locale): string {
  return company ? `\n\n—\n${getTranslator(locale)("notify.footer", { company: company.legalName, address: company.address, email: company.email })}` : "";
}

export const signed = (render: RenderNotification, company: Company | null): RenderNotification => (who, template, locale, channel, vars) => {
  const text = render(who, template, locale, channel, vars);
  return text && channel === "EMAIL" ? { ...text, body: text.body + companyLine(company, locale) } : text;
};

export const withFooter = (render: RenderReceipt, company: Company | null): RenderReceipt => (locale, receipt, vars) => {
  const text = render(locale, receipt, vars);
  return { ...text, body: text.body + companyLine(company, locale) };
};
