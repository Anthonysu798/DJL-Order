// /help (07 UX-009), in the look of the approved Help board. The board is an assistant chat; there is no assistant, so
// this is the same layout with what is real: topics that lead to written answers and, for a problem with an order, to
// one of the customer's own orders (whose help page takes the report); a search over the answers, in the browser; the
// support email; the 911 notice. Nothing here pretends to talk.
"use client";
import { useT } from "@maple/i18n";
import { ArrowLeft01Icon, HelpCircleIcon, Icon, Mail01Icon } from "@maple/ui";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { HelpPanel } from "./HelpAnswers.tsx";
import { HelpLiveStrip } from "./HelpOrders.tsx";
import { useHelpOrders } from "./helpOrders.ts";
import { HelpSearch } from "./HelpSearch.tsx";
import { HelpSide, HelpTips } from "./HelpSide.tsx";
import { ALL_QUESTIONS, answerKey, COMMON, isQuestion, questionKey, searchAnswers, topicOf, TOPICS, type QuestionId, type SearchEntry, type TopicKey } from "./helpTopics.ts";
import { HelpTopicGrid } from "./HelpTopics.tsx";
import "./styles/help.css";

export interface HelpPageProps {
  /** Where customers write to (set per environment; see contact.ts). */
  readonly email: string;
  /** "" or the language this address starts with ("/fr"); the legal links keep it. */
  readonly base?: string;
}

const LEGAL = ["terms", "privacy", "refunds", "accessibility"] as const;

function HelpHeader({ email }: { readonly email: string }) {
  const t = useT();
  return (
    <header className="hp-hd">
      <Link className="rnd plate press hp-back" href="/" aria-label={t("help.head.back")}><Icon icon={ArrowLeft01Icon} className="i" /></Link>
      <span className="hp-mark" aria-hidden="true"><Icon icon={HelpCircleIcon} className="i" /></span>
      <div className="hp-ti">
        <h1 id="hp-title">{t("shop.help.title")}</h1>
        <p><span className="hp-lg">{t("help.head.lead")}</span><span className="hp-sm">{t("help.head.short")}</span></p>
      </div>
      <a className="btn w d press hp-new" href={`mailto:${email}`} aria-label={t("help.head.email")}><Icon icon={Mail01Icon} className="i s" /><span>{t("help.head.email")}</span></a>
    </header>
  );
}

/** An address like /help#charged opens that answer. Answers outside the common list are shown through their topic. */
function useNamedAnswer(): { readonly topic: TopicKey | null; readonly opened: QuestionId | null } {
  const [named, setNamed] = useState<QuestionId | null>(null);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (isQuestion(id)) setNamed(id);
  }, []);
  useEffect(() => {
    if (named) document.getElementById(named)?.scrollIntoView({ block: "nearest" });
  }, [named]);
  const topic = named && !COMMON.includes(named) ? TOPICS.find((x) => x.questions.includes(named))?.key ?? null : null;
  return { topic, opened: named };
}

const calm = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function HelpPage({ email, base = "" }: HelpPageProps) {
  const t = useT();
  const named = useNamedAnswer();
  const [picked, setPicked] = useState<TopicKey | null | undefined>(undefined);
  const [typed, setTyped] = useState("");
  const orders = useHelpOrders();
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const query = typed.trim();
  const topic = query ? null : picked === undefined ? named.topic : picked;
  const entries = useMemo<readonly SearchEntry[]>(() => ALL_QUESTIONS.map((id) => ({ id, question: t(questionKey(id)), answer: t(answerKey(id)) })), [t]);
  const ids = useMemo(() => (query ? searchAnswers(query, entries) : topic ? topicOf(topic).questions : COMMON), [query, topic, entries]);
  const opened = query ? (ids.length === 1 ? ids[0] ?? null : null) : named.opened;
  const searching = query.length > 0;

  // After a topic is chosen or a search starts, bring its answers into view (the topics can fill a phone's screen).
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
  }, [topic, searching]);

  const pick = (next: TopicKey | null) => { moved.current = true; setTyped(""); setPicked(next); };
  const type = (next: string) => { moved.current = true; setTyped(next); };
  const status = searching ? t("help.answers.count", { count: ids.length }) : topic ? `${t(`help.topic.${topic}.label`)}: ${t("help.answers.count", { count: ids.length })}` : "";
  return (
    <main id="main" className="main hp" data-fill="">
      <div className="hp-chat">
        <HelpHeader email={email} />
        <HelpLiveStrip state={orders.state} />
        <div className="hp-th">
          <div className="hp-in">
            <div className="hp-hero"><h2>{t("help.hero.title")}</h2><p>{t("help.hero.body")}</p></div>
            <HelpTopicGrid chosen={topic} onPick={pick} />
            <HelpPanel key={query ? "search" : topic ?? "common"} topic={topic} query={query} ids={ids} base={base} opened={opened} email={email}
              orders={orders} onReset={() => pick(null)} headingRef={heading} />
            <HelpTips inColumn />
            <nav className="hp-legal" aria-label={t("shop.shell.footer")}>
              {LEGAL.map((page) => <Link key={page} href={`${base}/legal/${page}`}>{t(`shop.shell.${page}`)}</Link>)}
            </nav>
          </div>
        </div>
        <HelpSearch query={typed} onQuery={type} onSubmit={() => heading.current?.focus()} status={status} email={email} />
      </div>
      <HelpSide orders={orders.state} />
    </main>
  );
}
