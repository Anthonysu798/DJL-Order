// /restaurants — why a restaurant would want DJL Order, and the way in (07 §3).
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { LandingPage, landingFacts } from "@/features/landing/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { baseOf, localizedPath, pageAddresses, publicOrigin } from "@/features/search-engines/index.ts";

const PATH = "/restaurants", SHARE = "/share/restaurants.jpg";
/** Open Graph wants language_TERRITORY. */
const OG_LOCALE = { "en-CA": "en_CA", "fr-CA": "fr_CA", "zh-Hans": "zh_CN", "zh-Hant": "zh_TW" } as const;

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences(), t = getTranslator(locale), title = t("landing.metaTitle"), description = t("landing.metaDescription");
  return {
    title, description, ...(await pageAddresses(PATH)), robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    openGraph: { type: "website", siteName: "DJL Order", title, description, url: localizedPath(locale, PATH), locale: OG_LOCALE[locale], images: [{ url: SHARE, width: 1200, height: 630, alt: t("landing.hero.title") }] },
    twitter: { card: "summary_large_image", title, description, images: [SHARE] },
  };
}

export default async function Restaurants() {
  const { locale, pseudo, prefixed } = await readPreferences(), t = getTranslator(locale, { pseudo });
  return <LandingPage locale={locale} t={t} base={baseOf(locale, prefixed)} facts={landingFacts(t, locale, publicOrigin(), localizedPath(locale, PATH))} />;
}
