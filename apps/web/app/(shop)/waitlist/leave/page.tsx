// /waitlist/leave — take an email off the waitlist before anything is sent (EC-003, CASL).
import { getTranslator } from "@maple/i18n/server";
import { TitlePage } from "@/features/plain-page/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { LeaveWaitlistForm } from "@/features/waitlist/index.ts";

export const generateMetadata = localizedTitle("waitlist.leave.title");

export default async function Page() {
  const { locale, pseudo } = await readPreferences();
  const t = getTranslator(locale, { pseudo });
  return <TitlePage title={t("waitlist.leave.title")} lead={t("waitlist.leave.lead")}><LeaveWaitlistForm /></TitlePage>;
}
