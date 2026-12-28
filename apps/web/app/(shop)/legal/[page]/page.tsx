// /legal/terms · privacy · refunds · accessibility (07 UX-010).
import { getTranslator, termsText } from "@maple/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readPreferences } from "@/features/preferences/index.ts";
import { pageAddresses } from "@/features/search-engines/index.ts";
import { companyDetails, isLegalPage, LegalPage, privacyEmail, supportEmail } from "@/features/shop-help/index.ts";

interface Props { readonly params: Promise<{ page: string }>; readonly searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { page } = await params;
  if (!isLegalPage(page)) notFound();
  return { title: getTranslator((await readPreferences()).locale)(`legal.${page}.title`), ...(await pageAddresses(`/legal/${page}`)) };
}

export default async function Page({ params, searchParams }: Props) {
  const { page } = await params;
  if (!isLegalPage(page)) notFound();
  const { locale, pseudo } = await readPreferences();
  const v = (await searchParams)["v"]; // the version a receipt names (S6)
  return <LegalPage t={getTranslator(locale, { pseudo })} terms={termsText(typeof v === "string" ? v : undefined, locale, { pseudo })} page={page} company={companyDetails()} email={page === "privacy" ? privacyEmail() : supportEmail()} />;
}
