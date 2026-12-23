// 404 in the reader's language. Unknown ids and links someone cannot open land here too, so it never says whether
// the thing exists (AGENTS §5: 404, not 403).
import { getTranslator } from "@maple/i18n/server";
import { Brand } from "@maple/ui";
import Link from "next/link";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";

export const generateMetadata = localizedTitle("common.notFound.title");

export default async function NotFound() {
  const { locale } = await readPreferences();
  const t = getTranslator(locale);
  return (
    <main id="main" className="m-sky mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-6 px-6 py-10">
      <Brand />
      <div className="my-auto flex flex-col gap-3">
        <h1 className="font-display text-[40px] leading-[1.03] font-medium tracking-[-0.025em] text-balance text-ink sm:text-[60px]">{t("common.notFound.title")}</h1>
        <p className="text-[15px] text-ink-muted">{t("common.notFound.body")}</p>
        <Link href="/" className="mt-2 inline-flex min-h-11 w-fit items-center m-press rounded-full border border-line-strong bg-surface px-5 text-[15px] font-medium text-ink hover:border-ink">
          {t("common.notFound.home")}
        </Link>
      </div>
    </main>
  );
}
