// /help — the help centre: topics, answers, the customer's orders to get help with, and contact (07 UX-009).
import type { Metadata } from "next";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { baseOf, pageAddresses } from "@/features/search-engines/index.ts";
import { HelpPage, supportEmail } from "@/features/shop-help/index.ts";

const title = localizedTitle("shop.help.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), ...(await pageAddresses("/help")) });

export default async function Page() {
  const { locale, prefixed } = await readPreferences();
  return <HelpPage email={supportEmail()} base={baseOf(locale, prefixed)} />;
}
