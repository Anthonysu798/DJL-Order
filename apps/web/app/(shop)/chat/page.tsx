// /chat — ordering from ChatGPT or Claude: what the home page said about it before the home page became the restaurant
// feed (07 UX-001). A public page that search engines may read.
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { assistantLink, ChatOrderPage } from "@/features/chat-order/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { baseOf, pageAddresses } from "@/features/search-engines/index.ts";

export async function generateMetadata(): Promise<Metadata> {
  const t = getTranslator((await readPreferences()).locale);
  return { title: t("chatOrder.metaTitle"), description: t("chatOrder.metaDescription"), ...(await pageAddresses("/chat")) };
}

export default async function Page() {
  const { locale, pseudo, prefixed } = await readPreferences();
  const links = { chatgpt: assistantLink(process.env.CHATGPT_APP_URL), claude: assistantLink(process.env.CLAUDE_APP_URL) };
  return <ChatOrderPage locale={locale} t={getTranslator(locale, { pseudo })} links={links} base={baseOf(locale, prefixed)} />;
}
