// /chat: ordering from ChatGPT or Claude. What the home page used to say about it, in the approved look: the offer and
// the way into each assistant, examples of what to ask, how it works beside an example order, and what an order costs.
// Nothing here is live data; the claims are the ones the site already made (restaurant prices, the flat $1 fee).
import type { Locale, MessageKey, MessageVars } from "@maple/i18n";
import { BubbleChatIcon, CreditCardIcon, Icon, SecurityLockIcon, ShoppingBasket01Icon } from "@maple/ui";
import { ASKS, type AssistantLinks } from "./chatOrderModel.ts";
import { MoneyRows, NextSteps } from "./MoneyRows.tsx";
import { PromptBand } from "./PromptBand.tsx";
import { SampleSlip } from "./SampleSlip.tsx";
import "./styles/chat.css";

type T = (key: MessageKey, values?: MessageVars) => string;

function Head({ t }: { readonly t: T }) {
  return (
    <div className="co-band-tx">
      <h1 id="co-title">{t("shop.home.assistantTitle")}</h1>
      <p>{t("shop.home.assistantLead")}</p>
      <p className="co-safe"><Icon icon={SecurityLockIcon} className="i s" />{t("shop.home.assistantPay")}</p>
    </div>
  );
}

/** A button per assistant whose app is listed; with neither, the page says so instead of linking nowhere. */
function Open({ t, links }: { readonly t: T; readonly links: AssistantLinks }) {
  if (!links.chatgpt && !links.claude) return <p className="co-soon">{t("shop.home.assistantSoon")}</p>;
  return (
    <>
      {links.chatgpt ? <a className="co-ai gpt" href={links.chatgpt} rel="noreferrer"><i className="co-lg gpt" aria-hidden="true" />{t("shop.home.openChatgpt")}</a> : null}
      {links.claude ? <a className="co-ai cld" href={links.claude} rel="noreferrer"><i className="co-lg cld" aria-hidden="true" />{t("shop.home.openClaude")}</a> : null}
    </>
  );
}

const STEPS = [["ask", BubbleChatIcon], ["cart", ShoppingBasket01Icon], ["pay", CreditCardIcon]] as const;

function How({ t, locale }: { readonly t: T; readonly locale: Locale }) {
  return (
    <section className="sec co-two rise" style={{ animationDelay: "70ms" }} aria-labelledby="co-how">
      <div>
        <div className="co-h">
          <h2 id="co-how">{t("chatOrder.how.title")}</h2>
          <p>{t("shop.help.chat.a")}</p>
        </div>
        <ol className="wb-card co-steps">
          {STEPS.map(([k, icon]) => (
            <li key={k} className="wb-row">
              <span className="wb-ic"><Icon icon={icon} className="i" /></span>
              <div className="wb-tx"><b>{t(`chatOrder.how.${k}.title`)}</b><span>{t(`chatOrder.how.${k}.body`)}</span></div>
            </li>
          ))}
        </ol>
      </div>
      <SampleSlip t={t} locale={locale} />
    </section>
  );
}

interface Props {
  readonly t: T;
  readonly locale: Locale;
  readonly links: AssistantLinks;
  /** "" or the language this address starts with ("/fr"); the links on the page keep it. */
  readonly base?: string;
}

export function ChatOrderPage({ t, locale, links, base = "" }: Props) {
  const asks = ASKS.map((a) => ({ who: a.who, text: t(a.key) }));
  const labels = { examples: t("chatOrder.examples"), pause: t("chatOrder.pause"), play: t("chatOrder.play") };
  return (
    <main id="main" className="main wb-pg">
      <PromptBand head={<Head t={t} />} actions={<Open t={t} links={links} />} asks={asks} labels={labels} />
      <How t={t} locale={locale} />
      <MoneyRows t={t} />
      <NextSteps t={t} base={base} />
    </main>
  );
}
