// /legal/terms · privacy · refunds · accessibility (07 UX-010).
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readPreferences } from "@/features/preferences/index.ts";
import { pageAddresses } from "@/features/search-engines/index.ts";
import { isLegalPage, LegalPage, privacyEmail, supportEmail } from "@/features/shop-help/index.ts";

interface Props { readonly params: Promise<{ page: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page } = await params;
  if (!isLegalPage(page)) notFound();
  return { title: getTranslator((await readPreferences()).locale)(`legal.${page}.title`), ...(await pageAddresses(`/legal/${page}`)) };
}

export default async function Page({ params }: Props) {
  const { page } = await params;
  if (!isLegalPage(page)) notFound();
  const { locale, pseudo } = await readPreferences();
  return <LegalPage t={getTranslator(locale, { pseudo })} page={page} email={page === "privacy" ? privacyEmail() : supportEmail()} />;
}
