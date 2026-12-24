// 404 in the reader's language. Unknown ids and links someone cannot open land here too, so it never says whether
// the thing exists (AGENTS §5: 404, not 403).
import { getTranslator } from "@maple/i18n/server";
import { Blank, buttonVariants, cn } from "@maple/ui";
import Link from "next/link";
import { PlainHeader } from "@/features/plain-page/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";

export const generateMetadata = localizedTitle("common.notFound.title");

export default async function NotFound() {
  const { locale } = await readPreferences();
  const t = getTranslator(locale);
  return (
    <div className="m-plain flex min-h-dvh flex-col">
      <PlainHeader />
      <main id="main" className="flex-1 px-4">
        <Blank page title={<h1>{t("common.notFound.title")}</h1>} body={t("common.notFound.body")}
          action={<Link href="/" className={cn(buttonVariants({ variant: "secondary", size: "lg", shape: "key" }))}>{t("common.notFound.home")}</Link>} />
      </main>
    </div>
  );
}
