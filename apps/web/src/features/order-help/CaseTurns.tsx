// One report and what was said about it, as turns of a conversation (09 §5): the customer's words on the right, the
// support staff's on the left under their own label. A report sent during this visit also carries its reference and
// the photos that went with it; the thread itself returns neither.
"use client";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Alert02Icon, AlertCircleIcon, BubbleChatIcon, HeadsetIcon, Icon, Tick02Icon } from "@maple/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { categoryWord } from "./issueWords.ts";
import type { PhotosLeft } from "./photos.ts";
import { SentPhotos } from "./PhotoTray.tsx";
import type { SentReport } from "./useReport.ts";
import type { SupportCase } from "./useSupportThread.ts";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone; // the customer's own clock

function useClock(): (iso: string) => string {
  const locale = useLocale();
  return (iso) => formatScheduled(iso, locale, zone());
}

function Mine({ at, children }: { readonly at: string; readonly children: ReactNode }) {
  const t = useT();
  const clock = useClock();
  return (
    <div className="hc-m me">
      <div className="hc-b">{children}<p className="hc-meta">{t("track.support.you")} · <time dateTime={at}>{clock(at)}</time></p></div>
    </div>
  );
}

/** Written by a person on the support team, and labelled so. */
function Theirs({ at, body }: { readonly at: string; readonly body: string }) {
  const t = useT();
  const clock = useClock();
  return (
    <div className="hc-m">
      <span className="hc-av" aria-hidden="true"><Icon icon={HeadsetIcon} /></span>
      <div className="hc-b"><p className="hc-t">{body}</p><p className="hc-meta">{t("helpChat.thread.staff")} · <time dateTime={at}>{clock(at)}</time></p></div>
    </div>
  );
}

/** A line from the page itself (not a person): what happens next. */
function Note({ children }: { readonly children: ReactNode }) {
  return <div className="hc-m"><span className="hc-av" aria-hidden="true"><Icon icon={BubbleChatIcon} /></span><div className="hc-b"><p className="hc-t">{children}</p></div></div>;
}

/** The report arrived but some photos did not: say so, and let them try again without writing it all once more. */
function PhotosMissing({ first, retry }: { readonly first: PhotosLeft; readonly retry: (left: PhotosLeft) => Promise<PhotosLeft> }) {
  const t = useT();
  const [left, setLeft] = useState(first);
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    const next = await retry(left);
    setLeft({ ...next, unreadable: next.unreadable + left.unreadable });
    setBusy(false);
  };
  if (left.waiting.length === 0 && left.unreadable === 0) return null;
  return (
    <div className="hc-left">
      {left.waiting.length > 0 ? (
        <p className="hc-fail" role="status"><Icon icon={AlertCircleIcon} className="i s" /><span>{t("track.issue.photos.waiting", { quantity: left.waiting.length })}</span>
          <button type="button" disabled={busy} onClick={() => void again()}>{busy ? <i className="wb-spin" /> : t("common.actions.retry")}</button></p>
      ) : null}
      {left.unreadable > 0 ? <p className="hc-fail" role="status"><Icon icon={AlertCircleIcon} className="i s" /><span>{t("track.issue.photos.unreadable", { quantity: left.unreadable })}</span></p> : null}
    </div>
  );
}

/** "We've got it", with the reference. It takes the focus, because it replaced the form that was there. */
function SentFold({ sent, store, retry }: { readonly sent: SentReport; readonly store: string; readonly retry: (left: PhotosLeft) => Promise<PhotosLeft> }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <>
      <div ref={ref} tabIndex={-1} role="status" className="hc-fold">
        <Icon icon={HeadsetIcon} className="i s" /><h2>{t("track.issue.sentTitle")}</h2><code>{t("track.issue.reference", { reference: sent.result.reference })}</code>
        <span className="hc-ok" aria-hidden="true"><Icon icon={Tick02Icon} /></span>
      </div>
      {sent.result.priority === "URGENT" ? <div className="hc-urg" role="note"><Icon icon={Alert02Icon} className="i" /><p>{t("track.issue.sentUrgent")}</p></div> : null}
      <PhotosMissing first={sent.left} retry={retry} />
      <Note>{t("track.issue.sentBody", { store })}</Note>
    </>
  );
}

export interface CaseTurnsProps {
  readonly c: SupportCase;
  /** Set when this is the report sent during this visit. */
  readonly sent: SentReport | null;
  readonly store: string;
  readonly retryPhotos: (left: PhotosLeft) => Promise<PhotosLeft>;
  /** Offered when several reports can be answered and the message box is on another one. */
  readonly onAnswer?: () => void;
}

export function CaseTurns({ c, sent, store, retryPhotos, onAnswer }: CaseTurnsProps) {
  const t = useT();
  const clock = useClock();
  const photos = sent?.photos ?? [];
  return (
    <section className="hc-case" aria-labelledby={`hc-case-${c.id}`}>
      <h2 id={`hc-case-${c.id}`} className="hc-day"><b>{t(`track.issue.category.${categoryWord(c.category)}`)}</b> · {t("track.support.opened", { time: clock(c.opened_at) })}</h2>
      {c.description || photos.length > 0 ? (
        <Mine at={c.opened_at}><SentPhotos photos={photos} />{c.description ? <p className="hc-t">{c.description}</p> : null}</Mine>
      ) : null}
      {sent ? <SentFold sent={sent} store={store} retry={retryPhotos} /> : (
        <p className="hc-fold"><Icon icon={HeadsetIcon} className="i s" /><b>{t(`track.support.state.${c.status}`)}</b>{c.status === "DONE" ? <span className="hc-ok" aria-hidden="true"><Icon icon={Tick02Icon} /></span> : null}</p>
      )}
      {c.messages.map((m) => (m.from_us ? <Theirs key={m.id} at={m.sent_at} body={m.body} /> : <Mine key={m.id} at={m.sent_at}><p className="hc-t">{m.body}</p></Mine>))}
      {c.messages.length === 0 && c.status === "OPEN" && !sent ? <Note>{t("track.support.waiting")}</Note> : null}
      {onAnswer ? <div className="hc-cs"><button type="button" className="hc-chip" onClick={onAnswer}>{t("helpChat.composer.answerThis")}</button></div> : null}
    </section>
  );
}
