// The restaurants page as facts (schema.org): who we are, what the service costs, and every question with its answer. Only what the
// page itself says; an address, ratings or a price we don't have are left out rather than guessed.
import { htmlLang, type Locale } from "@maple/i18n";
import { absolute, organization } from "../search-engines/index.ts";
import { ALL_QUESTIONS } from "./questions/questions.ts";
import type { T } from "./types.ts";

/** The day the page last said something new. Change it with the words. */
export const UPDATED = "2026-12-24";

export function landingFacts(t: T, locale: Locale, origin: URL | undefined, path: string): object {
  const at = absolute(origin), language = htmlLang(locale), page = at(path), us = organization(at, t("landing.qa.about.a"));
  const service = {
    "@type": "Service", "@id": `${page}#service`, name: "DJL Order", serviceType: "Online ordering for restaurants", description: t("landing.metaDescription"), provider: { "@id": us["@id"] }, areaServed: us.areaServed,
    audience: { "@type": "BusinessAudience", audienceType: "Restaurants" },
    offers: { "@type": "Offer", priceCurrency: "CAD", price: "0", description: t("landing.qa.cost.a"), url: page },
  };
  const faq = { "@type": "FAQPage", "@id": `${page}#questions`, inLanguage: language, mainEntity: ALL_QUESTIONS.map((q) => ({ "@type": "Question", name: t(`landing.qa.${q}.q`), acceptedAnswer: { "@type": "Answer", text: t(`landing.qa.${q}.a`) } })) };
  const web = { "@type": "WebPage", "@id": page, url: page, name: t("landing.metaTitle"), description: t("landing.metaDescription"), inLanguage: language, dateModified: UPDATED, about: { "@id": service["@id"] }, publisher: { "@id": us["@id"] } };
  return { "@context": "https://schema.org", "@graph": [us, web, service, faq] };
}
