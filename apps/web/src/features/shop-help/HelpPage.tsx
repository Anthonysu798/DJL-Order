// /help (07 UX-009): short answers in plain words, then how to reach a person. <details> works without script.
import type { MessageKey } from "@maple/i18n";
import { ChevronDownIcon, Icon } from "@maple/ui";
import { TitlePage } from "../plain-page/index.ts";

const QUESTIONS = ["fees", "charged", "cancel", "wrong", "allergy", "chat", "ranking"] as const;
type T = (key: MessageKey, vars?: Record<string, string>) => string;

export function HelpPage({ t, email }: { readonly t: T; readonly email: string }) {
  const contact = (
    <section aria-labelledby="contact-title">
      <h2 id="contact-title" className="text-xl font-bold text-ink">{t("shop.help.contactTitle")}</h2>
      <p className="mt-1 max-w-[44ch] text-[15px] break-words text-ink-muted">{t("shop.help.contactBody", { email })}</p>
    </section>
  );
  return (
    <TitlePage title={t("shop.help.title")} lead={t("shop.help.lead")} aside={contact}>
      <div className="divide-y divide-line border-y border-line">
        {QUESTIONS.map((q) => (
          <details key={q} id={q} className="group">
            <summary className="flex min-h-15 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-medium text-ink [&::-webkit-details-marker]:hidden">
              {t(`shop.help.${q}.q`)}<Icon icon={ChevronDownIcon} size={20} className="shrink-0 text-ink-subtle group-open:rotate-180" />
            </summary>
            <p className="max-w-[65ch] pb-5 text-base text-pretty text-ink-muted">{t(`shop.help.${q}.a`)}</p>
          </details>
        ))}
      </div>
    </TitlePage>
  );
}
