// /admin/verify — second sign-in step for staff (ADM-001). People without a staff role get a 404.
import { getTranslator } from "@maple/i18n/server";
import { Brand } from "@maple/ui";
import { VerifyIdentity } from "@/features/admin-verify/index.ts";
import { LanguagePicker } from "@/features/language-picker/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleMe } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("admin.verify.title");

export default async function VerifyPage() {
  const [{ locale }, me] = await Promise.all([readPreferences(), consoleMe()]);
  const t = getTranslator(locale);
  const { enrolled } = me;
  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-[448px] flex-col px-6 py-8">
      <div className="flex items-center justify-between gap-3"><Brand /><LanguagePicker /></div>
      <div className="my-auto py-12">
        <h1 className="font-display text-[34px] leading-[1.1] font-medium text-ink">{t(enrolled ? "admin.verify.title" : "admin.verify.setupTitle")}</h1>
        <p className="mt-3 mb-8 text-[15px] text-ink-muted">{t(enrolled ? "admin.verify.lead" : "admin.verify.setupLead")}</p>
        <VerifyIdentity me={{ enrolled, totp: me.totp, passkeys: me.passkeys }} />
      </div>
    </main>
  );
}
