// /waitlist — DJL Order isn't in this city yet (EC-003), or restaurant sign-ups are paused (09 §3, ?for=restaurant).
import { getTranslator } from "@maple/i18n/server";
import { TitlePage } from "@/features/plain-page/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { cityOf, WaitlistForm } from "@/features/waitlist/index.ts";

export const generateMetadata = localizedTitle("waitlist.submit");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ locale, pseudo }, q] = await Promise.all([readPreferences(), searchParams]);
  const t = getTranslator(locale, { pseudo });
  const kind = q["for"] === "restaurant" ? "RESTAURANT" : "CUSTOMER";
  const words = kind === "CUSTOMER" ? "customer" : "restaurant";
  const city = cityOf(typeof q["city"] === "string" ? q["city"] : "");
  return (
    <TitlePage lead={t(`waitlist.${words}.lead`)}
      title={city && kind === "CUSTOMER" ? t("shop.search.empty.NO_LIVE_STORES_NEARBY.titleIn", { place: city }) : t(`waitlist.${words}.title`)}>
      <WaitlistForm kind={kind} city={city} />
    </TitlePage>
  );
}
