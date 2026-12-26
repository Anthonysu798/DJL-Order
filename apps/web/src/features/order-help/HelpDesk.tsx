// Help for one order as a conversation (07 UX-009, 09 §5). What was already reported comes first, oldest at the top;
// writing a new report is the last turn, and a second report is one tap further, so an answer isn't sent as a new
// problem. A person on the support team answers: the page checks for answers every minute and says when one arrives.
"use client";
import type { OrderSupportThread, TrackedOrderStatus } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Icon, OfflineIcon, PlusSignIcon } from "@maple/ui";
import { useEffect, useRef, useState } from "react";
import { useOnline } from "../connectivity/index.ts";
import { CaseTurns } from "./CaseTurns.tsx";
import { Composer } from "./Composer.tsx";
import { conversation, replyTarget, staffReplies, turnCount } from "./deskModel.ts";
import { HelpHead } from "./HelpHead.tsx";
import { HelpSide, OrderStrip } from "./HelpSide.tsx";
import { ThreadSkeleton } from "./HelpSkeleton.tsx";
import { categoryWord } from "./issueWords.ts";
import { sendPhotos } from "./photos.ts";
import { ReportStep } from "./ReportStep.tsx";
import { useReply } from "./useReply.ts";
import { useReport, type ReportDraft, type SentReport } from "./useReport.ts";
import { useSupportThread, type SupportCase } from "./useSupportThread.ts";

const NEWS_MS = 6_000;

/** Says, once, that the support staff answered while the page was open. Nothing is said for what was there on arrival. */
function useNews(cases: readonly SupportCase[] | null): string {
  const t = useT();
  const seen = useRef<number | null>(null);
  const [news, setNews] = useState("");
  const count = cases ? staffReplies(cases) : null;
  useEffect(() => {
    if (count === null) return;
    const before = seen.current;
    seen.current = count;
    if (before === null || count <= before) return;
    setNews(t("helpChat.thread.newReply"));
    const id = window.setTimeout(() => setNews(""), NEWS_MS);
    return () => window.clearTimeout(id);
  }, [count, t]);
  return news;
}

interface ReplyBoxProps { readonly orderId: string; readonly token: string | null; readonly c: SupportCase; readonly several: boolean; readonly show: (t: OrderSupportThread) => void }

/** Keyed by the report it answers, so words meant for one never go to another. */
function ReplyBox({ orderId, token, c, several, show }: ReplyBoxProps) {
  const t = useT();
  const reply = useReply({ orderId, token, caseId: c.id, show });
  const topic = t(`track.issue.category.${categoryWord(c.category)}`);
  return (
    <Composer id="hc-reply" label={t("track.support.reply")} placeholder={t("helpChat.composer.reply")} sendLabel={t("track.support.send")} value={reply.text} busy={reply.busy} box={reply.box}
      fault={reply.missing ? t("track.support.missing") : null} problem={reply.problem} status={reply.sent ? t("track.support.sent") : ""}
      above={several ? <p className="hc-about">{t("helpChat.composer.target", { topic })}</p> : undefined} onChange={reply.setText} onSend={() => void reply.send()} />
  );
}

function ReportBox({ draft }: { readonly draft: ReportDraft }) {
  const t = useT();
  return (
    <Composer id="hc-report" label={t("track.issue.details")} placeholder={t("helpChat.composer.report")} sendLabel={t("track.issue.send")} value={draft.text} busy={draft.busy} box={draft.box}
      fault={draft.missing ? t("track.issue.detailsMissing") : null} problem={draft.problem} photos={{ list: draft.photos, problem: draft.photoProblem, choose: draft.choose, remove: draft.remove }}
      onChange={draft.setText} onSend={() => void draft.submit()} />
  );
}

/** Keeps the newest turn in view; a report being written starts at its question instead. */
function useFollow(key: string, reporting: boolean) {
  const pane = useRef<HTMLDivElement>(null);
  const step = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = pane.current;
    if (!el) return;
    if (reporting && step.current) el.scrollTop += step.current.getBoundingClientRect().top - el.getBoundingClientRect().top - 16;
    else el.scrollTop = el.scrollHeight;
  }, [key, reporting]);
  return { pane, step };
}

export interface HelpDeskProps { readonly orderId: string; readonly token: string | null; readonly order: TrackedOrderStatus; readonly onGone: () => void }

export function HelpDesk({ orderId, token, order, onGone }: HelpDeskProps) {
  const t = useT();
  const online = useOnline();
  const thread = useSupportThread(orderId, token);
  const [sent, setSent] = useState<SentReport | null>(null);
  const [another, setAnother] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const draft = useReport({ orderId, token, onGone, onSent: (s) => { setSent(s); setAnother(false); thread.refresh(); } });
  const news = useNews(thread.cases);

  const loading = thread.cases === null;
  const cases = conversation(thread.cases ?? [], sent);
  const talked = cases.length > 0;
  const reporting = !loading && !sent && (another || !talked);
  const target = reporting ? null : replyTarget(cases, picked);
  const several = cases.filter((c) => c.may_reply).length > 1;
  const canReport = talked && !reporting && !sent;
  const { pane, step } = useFollow(`${loading}:${turnCount(cases)}:${sent?.result.case_id ?? ""}`, reporting);
  const retryPhotos = (left: SentReport["left"]) => sendPhotos(orderId, token, left.caseId, left.waiting);
  // A second report was asked for: the question takes the focus, since the button that asked is gone.
  useEffect(() => { if (another) step.current?.querySelector<HTMLInputElement>("input:checked")?.focus({ preventScroll: true }); }, [another, step]);

  return (
    <main id="main" className="main hc" data-fill>
      <section className="hc-chat" aria-labelledby="hc-title">
        <HelpHead orderId={orderId} onAnother={canReport && target ? () => setAnother(true) : undefined} />
        <OrderStrip order={order} orderId={orderId} />
        {!online ? <p className="hc-off" role="status"><Icon icon={OfflineIcon} className="i s" />{t("track.offline")}</p> : null}
        <div ref={pane} className="hc-th" role="region" aria-label={t("helpChat.title")} tabIndex={0}>
          <div className="hc-in">
            {loading ? <ThreadSkeleton /> : cases.map((c) => (
              <CaseTurns key={c.id} c={c} sent={sent?.result.case_id === c.id ? sent : null} store={order.store_name} retryPhotos={retryPhotos}
                onAnswer={several && !reporting && c.may_reply && c.id !== target?.id ? () => setPicked(c.id) : undefined} />
            ))}
            {reporting ? (
              <div ref={step} className="hc-step">
                <ReportStep store={order.store_name} code={order.short_code} category={draft.category} busy={draft.busy} text={draft.text} photoCount={draft.photos.length}
                  onCategory={draft.setCategory} onCancel={another ? () => setAnother(false) : undefined} />
              </div>
            ) : null}
          </div>
        </div>
        <p role="status" className="cx-sr">{news}</p>
        {loading ? <div className="hc-cw" aria-hidden="true"><div className="hc-cw-in"><span className="sk hc-sk-cmp" /></div></div> : null}
        {reporting ? <div className="hc-cw"><ReportBox draft={draft} /></div> : null}
        {target ? <div className="hc-cw"><ReplyBox key={target.id} orderId={orderId} token={token} c={target} several={several} show={thread.show} /></div> : null}
        {canReport && !target ? (
          <div className="hc-cw"><div className="hc-cw-in hc-end"><p>{t("helpChat.composer.closed")}</p>
            <button type="button" className="btn w d press" onClick={() => setAnother(true)}><Icon icon={PlusSignIcon} className="i s" />{t("track.support.another")}</button></div></div>
        ) : null}
      </section>
      <HelpSide order={order} orderId={orderId} cases={loading ? null : cases} sentId={sent?.result.case_id ?? null} reference={sent?.result.reference ?? null} />
    </main>
  );
}
