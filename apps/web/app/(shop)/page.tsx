// / — landing (07 UX-001).
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { readPreferences } from "@/features/preferences/index.ts";
import { HomePage } from "@/features/shop-home/index.ts";
import { homeFacts, JsonLd, pageAddresses, publicOrigin } from "@/features/search-engines/index.ts";
import { CartBar } from "@/features/shop-shell/index.ts";

export async function generateMetadata(): Promise<Metadata> {
  const t = getTranslator((await readPreferences()).locale);
  return { title: t("shop.home.metaTitle"), description: t("shop.home.metaDescription"), ...(await pageAddresses("/")) };
}

/** Set once the app is listed with each assistant; until then the page says so instead of linking nowhere. */
const link = (value: string | undefined) => (value?.startsWith("https://") ? value : null);

export default async function Home() {
  const { locale, pseudo } = await readPreferences();
  return <><HomePage locale={locale} t={getTranslator(locale, { pseudo })} links={{ chatgpt: link(process.env.CHATGPT_APP_URL), claude: link(process.env.CLAUDE_APP_URL) }} /><CartBar /><JsonLd data={homeFacts(publicOrigin(), getTranslator(locale)("shop.home.metaDescription"))} /></>;
}
