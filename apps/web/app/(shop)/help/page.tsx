// /help — questions and contact (07 UX-009).
import { getTranslator } from "@maple/i18n/server";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { HelpPage, supportEmail } from "@/features/shop-help/index.ts";

export const generateMetadata = localizedTitle("shop.help.title");

export default async function Page() {
  const { locale, pseudo } = await readPreferences();
  return <HelpPage t={getTranslator(locale, { pseudo })} email={supportEmail()} />;
}
