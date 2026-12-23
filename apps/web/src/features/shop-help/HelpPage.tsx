// /help (07 UX-009): short answers in plain words, then how to reach a person. <details> works without script.
import type { MessageKey } from "@maple/i18n";

const QUESTIONS = ["fees", "charged", "cancel", "wrong", "allergy", "chat"] as const;
type T = (key: MessageKey, vars?: Record<string, string>) => string;

export function HelpPage({ t, email }: { readonly t: T; readonly email: string }) {
  return (
    <main id="main" className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-8 px-4 py-10 sm:px-6 lg:py-14">
      <div>
        <h1 className="font-display text-[40px] leading-[1.03] font-medium tracking-[-0.025em] text-balance text-ink sm:text-[60px]">{t("shop.help.title")}</h1>
        <p className="mt-2 text-lg text-ink-muted">{t("shop.help.lead")}</p>
      </div>
      <div className="flex flex-col gap-2">
        {QUESTIONS.map((q) => (
          <details key={q} id={q} className="m-card m-glow m-reveal group px-5 sm:px-6">
            <summary className="flex min-h-16 cursor-pointer items-center py-3 font-display text-[21px] font-medium text-ink marker:text-ink-subtle">{t(`shop.help.${q}.q`)}</summary>
            <p className="max-w-[65ch] pb-5 text-base text-ink-muted">{t(`shop.help.${q}.a`)}</p>
          </details>
        ))}
      </div>
      <section aria-labelledby="contact-title">
        <h2 id="contact-title" className="font-display text-[22px] font-medium text-ink">{t("shop.help.contactTitle")}</h2>
        <p className="mt-1 text-base break-words text-ink-muted">{t("shop.help.contactBody", { email })}</p>
      </section>
    </main>
  );
}
