// / (07 UX-001): the offer, one field to start, ordering from a chat, what it costs, and the way in for restaurants.
import type { Locale, MessageKey, MessageVars } from "@maple/i18n";
import { buttonVariants } from "@maple/ui";
import { SampleOrder } from "./SampleOrder.tsx";
import { StartSearch } from "./StartSearch.tsx";

type T = (key: MessageKey, values?: MessageVars) => string;
export interface AssistantLinks { readonly chatgpt: string | null; readonly claude: string | null }

const wrap = "mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8";
const h2 = "font-display text-[32px] leading-[1.1] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[52px]";
const split = "grid gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16";

function Chat({ t, links }: { readonly t: T; readonly links: AssistantLinks }) {
  const open = [[links.chatgpt, "shop.home.openChatgpt"], [links.claude, "shop.home.openClaude"]] as const;
  return (
    <section aria-labelledby="chat-title" className={`${wrap} py-4`}>
      <div className={`m-card m-night m-reveal overflow-hidden px-6 py-12 sm:px-12 lg:px-16 lg:py-24 ${split}`}>
      <div className="flex flex-col gap-5">
        <h2 id="chat-title" className={h2}>{t("shop.home.assistantTitle")}</h2>
        <p className="max-w-[44ch] text-[17px] text-ink-muted">{t("shop.home.assistantLead")}</p>
        {open.some(([href]) => href) ? (
          <div className="flex flex-wrap gap-3">{open.map(([href, key]) => (href ? <a key={key} href={href} rel="noreferrer" className={buttonVariants({ variant: "secondary" })}>{t(key)}</a> : null))}</div>
        ) : <p className="text-[15px] text-ink-subtle">{t("shop.home.assistantSoon")}</p>}
      </div>
      <div className="flex flex-col gap-8">
        <ul className="flex flex-col items-start gap-3">
          {(["two", "three"] as const).map((k) => <li key={k} className="m-reveal rounded-lg rounded-bl-[6px] bg-white/10 px-6 py-4 text-xl leading-snug text-balance text-ink sm:text-[26px]">{t(`shop.home.prompts.${k}`)}</li>)}
        </ul>
        <p className="text-[15px] text-ink-muted">{t("shop.home.assistantPay")}</p>
      </div>
      </div>
    </section>
  );
}

function Money({ t }: { readonly t: T }) {
  return (
    <section aria-labelledby="money-title" className={`${wrap} ${split} py-16 lg:py-28`}>
      <h2 id="money-title" className={h2}>{t("shop.home.moneyTitle")}</h2>
      <div className="flex flex-col gap-12">
        <dl className="m-card m-glow m-reveal flex flex-col gap-5 p-6 sm:p-10">
          {(["food", "fee", "tax", "delivery", "tip"] as const).map((k) => (
            <div key={k} className="flex flex-col gap-x-2 gap-y-0.5 sm:flex-row sm:items-baseline">
              <dt className="font-display text-xl font-medium text-ink sm:m-leader">{t(`shop.home.money.${k}`)}</dt>
              <dd className="text-[15px] text-ink-muted sm:shrink-0">{t(`shop.home.money.${k}Note`)}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-2 px-6 sm:px-10">
          <h2 className="font-display text-xl font-medium text-ink">{t("shop.home.chargeTitle")}</h2>
          <p className="max-w-[60ch] text-[15px] text-ink-muted">{t("shop.home.chargeBody")}</p>
        </div>
      </div>
    </section>
  );
}

export function HomePage({ t, locale, links }: { readonly t: T; readonly locale: Locale; readonly links: AssistantLinks }) {
  return (
    <main id="main" className="flex-1">
      <section className={`${wrap} grid items-center gap-12 py-10 lg:min-h-[calc(100dvh-140px)] lg:grid-cols-2 lg:gap-14 lg:py-10`}>
        <div className="flex max-w-[640px] flex-col gap-10">
          <div className="flex flex-col gap-5">
            <h1 className="font-display text-[44px] leading-[1] font-medium tracking-[-0.03em] text-balance break-keep text-ink sm:text-[64px] lg:text-[68px] xl:text-[72px]">{t("shop.home.title")}</h1>
            <p className="max-w-[36ch] text-lg text-ink-muted sm:text-xl">{t("shop.home.lead")}</p>
          </div>
          <StartSearch />
        </div>
        <SampleOrder t={t} locale={locale} />
      </section>
      <Chat t={t} links={links} />
      <Money t={t} />
      <section aria-labelledby="restaurants-title" className={`${wrap} pb-16 lg:pb-28`}>
        <div className="m-card m-glow m-reveal flex flex-col items-start justify-between gap-6 p-6 sm:p-10 md:flex-row md:items-center">
          <div>
            <h2 id="restaurants-title" className="font-display text-[32px] leading-tight font-medium tracking-[-0.01em] text-ink">{t("shop.home.restaurantsTitle")}</h2>
            <p className="mt-2 max-w-[56ch] text-[15px] text-ink-muted">{t("shop.home.restaurantsBody")}</p>
          </div>
          <a href="/sign-in?mode=signup" className={buttonVariants({ variant: "secondary", size: "lg" })}>{t("shop.home.restaurantsAction")}</a>
        </div>
      </section>
    </main>
  );
}
