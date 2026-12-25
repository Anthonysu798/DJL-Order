// The answers under the topics: the common questions, one topic's answers (with the 911 notice and the customer's
// orders where the topic needs them), or what the search found. A question opens in place (<details>, so it also
// works before the page's script has loaded).
"use client";
import { useT } from "@maple/i18n";
import { Alert02Icon, ArrowDown01Icon, ArrowRight01Icon, HelpCircleIcon, Icon, Mail01Icon, Search01Icon } from "@maple/ui";
import Link from "next/link";
import type { Ref } from "react";
import { HelpOrderPicker } from "./HelpOrders.tsx";
import type { HelpOrdersState } from "./helpOrders.ts";
import { answerKey, LINKS, QUESTION_LINK, questionKey, topicOf, type QuestionId, type TopicKey } from "./helpTopics.ts";

export function HelpUrgent() {
  const t = useT();
  return (
    <div className="hp-urg" role="note">
      <Icon icon={Alert02Icon} className="i" />
      <p><b>{t("help.urgent.title")}</b>{t("help.urgent.body")}</p>
    </div>
  );
}

interface ListProps {
  readonly ids: readonly QuestionId[];
  /** "" or the language the address starts with: the legal pages keep it. */
  readonly base: string;
  /** The question to show open (the one an address like /help#charged names, or the only one a search found). */
  readonly opened: QuestionId | null;
}

function AnswerLink({ id, base }: { readonly id: QuestionId; readonly base: string }) {
  const t = useT();
  const name = QUESTION_LINK[id];
  if (!name) return null;
  const { href, legal } = LINKS[name];
  return <Link className="hp-lk" href={legal ? `${base}${href}` : href}>{t(`help.link.${name}`)}<Icon icon={ArrowRight01Icon} className="i s" /></Link>;
}

export function HelpAnswerList({ ids, base, opened }: ListProps) {
  const t = useT();
  return (
    <div className="hp-card hp-faq">
      {ids.map((id) => (
        <details key={id} id={id} className="hp-q" open={opened === id}>
          <summary><span>{t(questionKey(id))}</span><Icon icon={ArrowDown01Icon} className="i s" /></summary>
          <div className="hp-qa"><p>{t(answerKey(id))}</p><AnswerLink id={id} base={base} /></div>
        </details>
      ))}
    </div>
  );
}

export interface HelpPanelProps extends ListProps {
  readonly topic: TopicKey | null;
  /** What was typed in the search field, trimmed; "" when the search is not in use. */
  readonly query: string;
  readonly email: string;
  readonly orders: { readonly state: HelpOrdersState; readonly retry: () => void };
  readonly onReset: () => void;
  readonly headingRef: Ref<HTMLHeadingElement>;
}

function PanelHead({ topic, query, count, headingRef }: Pick<HelpPanelProps, "topic" | "query" | "headingRef"> & { readonly count: number }) {
  const t = useT();
  if (query) {
    return <div className="hp-bh"><h2 id="hp-answers" tabIndex={-1} ref={headingRef}>{t("help.answers.for", { query })}<small>{t("help.answers.count", { count })}</small></h2></div>;
  }
  if (!topic) return <div className="hp-bh"><h2 id="hp-answers" tabIndex={-1} ref={headingRef}>{t("help.answers.common")}</h2></div>;
  return (
    <div className="hp-bh">
      <h2 id="hp-answers" tabIndex={-1} ref={headingRef}>{t(`help.topic.${topic}.label`)}</h2>
      {topicOf(topic).urgent ? null : <p className="hp-t">{t(`help.topic.${topic}.lead`)}</p>}
    </div>
  );
}

/** One block: heading, then what the topic needs, then the questions, then the ways on from here. */
export function HelpPanel({ topic, query, ids, base, opened, email, orders, onReset, headingRef }: HelpPanelProps) {
  const t = useT();
  const shown = query ? null : topic ? topicOf(topic) : null;
  const icon = query ? Search01Icon : shown ? shown.icon : HelpCircleIcon;
  const narrowed = Boolean(query || topic);
  return (
    <section className="hp-m" aria-labelledby="hp-answers">
      <span className={shown?.urgent ? "hp-av hot" : "hp-av"} aria-hidden="true"><Icon icon={icon} className="i" /></span>
      <div className="hp-b">
        <PanelHead topic={topic} query={query} count={ids.length} headingRef={headingRef} />
        {shown?.urgent ? <><HelpUrgent /><p className="hp-t">{t(`help.topic.${shown.key}.lead`)}</p></> : null}
        {shown?.orders ? <HelpOrderPicker state={orders.state} retry={orders.retry} to={shown.orders} /> : null}
        {ids.length > 0 ? <HelpAnswerList ids={ids} base={base} opened={opened} /> : <p className="hp-t">{t("help.answers.none")}</p>}
        <div className="hp-cs">
          <a className="hp-chip" href={`mailto:${email}`}><Icon icon={Mail01Icon} className="i s" />{t("help.head.email")}</a>
          {narrowed ? <button type="button" className="hp-chip" onClick={onReset}>{t("help.answers.all")}</button> : null}
        </div>
      </div>
    </section>
  );
}
