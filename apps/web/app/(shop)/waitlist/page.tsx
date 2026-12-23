// /waitlist — DJL Order isn't in this city yet (EC-003), or restaurant sign-ups are paused (09 §3, ?for=restaurant).
import { getTranslator } from "@maple/i18n/server";
import { Panel } from "@maple/ui";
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
    <main id="main" className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-6 px-4 py-8 pb-32 sm:px-6 sm:py-12">
      <div>
        <h1 className="font-display text-[40px] leading-[1.03] font-medium tracking-[-0.025em] text-balance text-ink sm:text-[52px]">{city && kind === "CUSTOMER" ? t("shop.search.empty.NO_LIVE_STORES_NEARBY.titleIn", { place: city }) : t(`waitlist.${words}.title`)}</h1>
        <p className="mt-2 text-[15px] text-ink-muted">{t(`waitlist.${words}.lead`)}</p>
      </div>
      <Panel><WaitlistForm kind={kind} city={city} /></Panel>
    </main>
  );
}
