// An address inside the console that leads nowhere, or to something this role may not open: the same words for both, so
// the page never says whether the thing exists (AGENTS §5: 404, not 403). Only staff get this far; others see the site's 404.
import { getTranslator } from "@maple/i18n/server";
import { buttonVariants } from "@maple/ui";
import Link from "next/link";
import { ConsoleEmpty } from "@/features/admin-shell/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";

export default async function ConsoleNotFound() {
  const t = getTranslator((await readPreferences()).locale);
  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pt-6 sm:pr-6 sm:pl-3">
      <div className="m-card">
        <ConsoleEmpty art="canada" title={<h1>{t("staffConsole.missing.title")}</h1>} body={t("staffConsole.missing.body")}
          action={<Link href="/admin" className={buttonVariants({ variant: "secondary" })}>{t("staffConsole.missing.home")}</Link>} />
      </div>
    </div>
  );
}
