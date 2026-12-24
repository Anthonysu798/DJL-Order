// /help — questions and contact (07 UX-009).
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { pageAddresses } from "@/features/search-engines/index.ts";
import { HelpPage, supportEmail } from "@/features/shop-help/index.ts";

const title = localizedTitle("shop.help.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), ...(await pageAddresses("/help")) });

export default async function Page() {
  const { locale, pseudo } = await readPreferences();
  return <HelpPage t={getTranslator(locale, { pseudo })} email={supportEmail()} />;
}
