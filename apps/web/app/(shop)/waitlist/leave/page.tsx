// /waitlist/leave — take an email off the waitlist before anything is sent (EC-003, CASL).
import { getTranslator } from "@maple/i18n/server";
import { Panel } from "@maple/ui";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { LeaveWaitlistForm } from "@/features/waitlist/index.ts";

export const generateMetadata = localizedTitle("waitlist.leave.title");

export default async function Page() {
  const { locale, pseudo } = await readPreferences();
  const t = getTranslator(locale, { pseudo });
  return (
    <main id="main" className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-6 px-4 py-8 pb-32 sm:px-6 sm:py-12">
      <div>
        <h1 className="font-display text-[40px] leading-[1.03] font-medium tracking-[-0.025em] text-balance text-ink sm:text-[52px]">{t("waitlist.leave.title")}</h1>
        <p className="mt-2 text-[15px] text-ink-muted">{t("waitlist.leave.lead")}</p>
      </div>
      <Panel><LeaveWaitlistForm /></Panel>
    </main>
  );
}
