// /admin/verify — second sign-in step for staff (ADM-001). People without a staff role get a 404.
import { getTranslator } from "@maple/i18n/server";
import { Brand } from "@maple/ui";
import Image from "next/image";
import { SignOutButton } from "@/features/admin-shell/index.ts";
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
    <div className="m-console grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <main id="main" className="mx-auto flex w-full max-w-[496px] flex-col bg-surface px-6 py-6 lg:max-w-none lg:border-r lg:border-line lg:px-16">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5"><Brand /><span className="rounded-[6px] border border-line px-1.5 py-0.5 text-xs leading-none text-ink-subtle">{t("staffConsole.product")}</span></span>
          <span className="flex items-center gap-1"><LanguagePicker /><SignOutButton /></span>
        </div>
        <div className="my-auto w-full max-w-[400px] py-12 lg:mx-auto">
          <h1 className="font-display text-[32px] leading-10 font-medium tracking-[-0.02em] text-ink">{t(enrolled ? "admin.verify.title" : "admin.verify.setupTitle")}</h1>
          <p className="mt-2 mb-8 text-[15px] text-ink-muted">{t(enrolled ? "admin.verify.lead" : "admin.verify.setupLead")}</p>
          <VerifyIdentity me={{ enrolled, totp: me.totp, passkeys: me.passkeys }} />
        </div>
      </main>
      <aside className="hidden flex-col items-center justify-center gap-6 px-12 lg:flex">
        <Image src="/console/food.webp" alt="" width={320} height={320} priority className="size-80 mix-blend-multiply" />
        <p className="max-w-[36ch] text-center text-[15px] text-ink-muted">{t("staffConsole.verify.aside")}</p>
      </aside>
    </div>
  );
}
