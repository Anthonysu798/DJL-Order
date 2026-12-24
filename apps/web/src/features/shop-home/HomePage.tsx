// / (07 UX-001): the offer, one field to start, ordering from a chat, what it costs, and the way in for restaurants.
import type { Locale, MessageKey, MessageVars } from "@maple/i18n";
import { buttonVariants, cn } from "@maple/ui";
import { PLAIN_WIDTH } from "../plain-page/index.ts";
import { KitchenPhoto } from "../sign-in/index.ts";
import { SampleOrder } from "./SampleOrder.tsx";
import { StartSearch } from "./StartSearch.tsx";

type T = (key: MessageKey, values?: MessageVars) => string;
export interface AssistantLinks { readonly chatgpt: string | null; readonly claude: string | null }

const h2 = "text-[32px] leading-[1.15] font-bold tracking-[-0.02em] text-balance text-ink sm:text-[36px]";
const split = "grid gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-16";
const block = "py-12 sm:py-16 md:py-20";

function Chat({ t, locale, links }: { readonly t: T; readonly locale: Locale; readonly links: AssistantLinks }) {
  const open = [[links.chatgpt, "shop.home.openChatgpt"], [links.claude, "shop.home.openClaude"]] as const;
  return (
    <section aria-labelledby="chat-title" className="border-y border-line bg-sunken">
      <div className={`${PLAIN_WIDTH} ${block} grid items-center gap-10 md:grid-cols-2 md:gap-16`}>
        <div>
          <h2 id="chat-title" className={h2}>{t("shop.home.assistantTitle")}</h2>
          <p className="mt-3 max-w-[48ch] text-base text-pretty text-ink-muted">{t("shop.home.assistantLead")}</p>
          <ul className="mt-6 divide-y divide-line-strong border-y border-line-strong">
            {(["two", "three"] as const).map((k) => <li key={k} className="py-3 text-base text-ink">{t(`shop.home.prompts.${k}`)}</li>)}
          </ul>
          <p className="mt-6 text-[15px] text-ink-muted">{t("shop.home.assistantPay")}</p>
          {open.some(([href]) => href) ? (
            <div className="mt-6 flex flex-wrap gap-3">{open.map(([href, key]) => (href ? <a key={key} href={href} rel="noreferrer" className={buttonVariants({ variant: "primary", shape: "key" })}>{t(key)}</a> : null))}</div>
          ) : <p className="mt-1 text-[15px] text-ink-muted">{t("shop.home.assistantSoon")}</p>}
        </div>
        <SampleOrder t={t} locale={locale} />
      </div>
    </section>
  );
}

function Money({ t }: { readonly t: T }) {
  return (
    <section aria-labelledby="money-title" className={`${PLAIN_WIDTH} ${split} ${block}`}>
      <h2 id="money-title" className={h2}>{t("shop.home.moneyTitle")}</h2>
      <div>
        <dl className="divide-y divide-line border-y border-line">
          {(["food", "fee", "tax", "delivery", "tip"] as const).map((k) => (
            <div key={k} className="grid gap-x-6 gap-y-0.5 py-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
              <dt className="text-base font-medium text-ink">{t(`shop.home.money.${k}`)}</dt>
              <dd className="text-base text-ink-muted">{t(`shop.home.money.${k}Note`)}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-8 text-[17px] font-medium text-ink">{t("shop.home.chargeTitle")}</h3>
        <p className="mt-1 max-w-[60ch] text-[15px] text-pretty text-ink-muted">{t("shop.home.chargeBody")}</p>
      </div>
    </section>
  );
}

export function HomePage({ t, locale, links }: { readonly t: T; readonly locale: Locale; readonly links: AssistantLinks }) {
  return (
    <main id="main" className="flex-1">
      <section className={`${PLAIN_WIDTH} grid items-center gap-10 py-10 sm:py-14 md:grid-cols-2 md:gap-16 md:py-16`}>
        <div>
          <h1 className="text-[38px] leading-[1.08] font-bold tracking-[-0.03em] text-balance break-keep text-ink sm:text-[56px] lg:text-[60px]">{t("shop.home.title")}</h1>
          <p className="mt-4 max-w-[38ch] text-lg text-pretty text-ink-muted">{t("shop.home.lead")}</p>
          <div className="mt-8"><StartSearch /></div>
        </div>
        <KitchenPhoto sizes="(min-width: 1024px) 600px, 100vw" className="aspect-[4/3] w-full rounded-lg md:aspect-square" />
      </section>
      <Chat t={t} locale={locale} links={links} />
      <Money t={t} />
      <section aria-labelledby="restaurants-title" className="border-t border-line">
        <div className={`${PLAIN_WIDTH} flex flex-col items-start justify-between gap-6 py-12 md:flex-row md:items-center`}>
          <div>
            <h2 id="restaurants-title" className="text-2xl leading-8 font-bold tracking-[-0.01em] text-ink">{t("shop.home.restaurantsTitle")}</h2>
            <p className="mt-1.5 max-w-[56ch] text-base text-pretty text-ink-muted">{t("shop.home.restaurantsBody")}</p>
          </div>
          <a href="/sign-in?mode=signup" className={cn(buttonVariants({ variant: "secondary", size: "lg", shape: "key" }), "shrink-0")}>{t("shop.home.restaurantsAction")}</a>
        </div>
      </section>
    </main>
  );
}
