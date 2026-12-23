// The customer's side of a support case (09 §5): what they told us, our answers, and a place to answer back.
"use client";
import type { OrderSupportThread } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, Button, StatusChip } from "@maple/ui";
import { useRef, useState, type FormEvent } from "react";
import { trackingApi } from "../order-tracking/index.ts";
import { categoryWord, problemOf } from "./issueWords.ts";
import type { SupportThreadState } from "./useSupportThread.ts";

type Case = OrderSupportThread["cases"][number];
interface Props { readonly orderId: string; readonly token: string | null; readonly thread: SupportThreadState }
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone; // the customer's own clock

function Answer({ c, orderId, token, thread }: Props & { readonly c: Case }) {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  const key = useRef(crypto.randomUUID());
  const [text, setText] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<ReturnType<typeof problemOf> | null>(null);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    setMissing(!body);
    if (!body) { box.current?.focus(); return; }
    setBusy(true);
    setProblem(null);
    try {
      thread.show(await trackingApi.answer(orderId, token, c.id, body, key.current));
      key.current = crypto.randomUUID();
      setText("");
      setSent(true);
    } catch (err) { setProblem(problemOf(err)); } finally { setBusy(false); }
  };
  const id = `answer-${c.id}`;
  return (
    <form noValidate onSubmit={(e) => void send(e)} className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-ink">{t("track.support.reply")}</label>
      <textarea ref={box} id={id} rows={3} maxLength={1000} value={text} disabled={busy} aria-invalid={missing || undefined} aria-describedby={missing ? `${id}-error` : undefined}
        onChange={(e) => { setText(e.target.value); setMissing(false); setSent(false); key.current = crypto.randomUUID(); }}
        className="rounded-sm border border-field bg-surface px-3 py-2.5 text-base text-ink hover:border-line-strong focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none aria-invalid:border-danger" />
      {missing ? <p id={`${id}-error`} role="alert" className="text-sm text-danger">{t("track.support.missing")}</p> : null}
      {problem ? <div role="alert"><Banner tone={problem === "limited" ? "warning" : "danger"}>{t(`track.issue.${problem}`)}</Banner></div> : null}
      <Button type="submit" busy={busy} className="mt-1 w-fit">{t("track.support.send")}</Button>
      <p role="status" className="text-sm text-ink-muted">{sent ? t("track.support.sent") : ""}</p>
    </form>
  );
}

function OneCase({ c, ...rest }: Props & { readonly c: Case }) {
  const t = useT();
  const locale = useLocale();
  const at = (iso: string) => formatScheduled(iso, locale, zone());
  return (
    <li className="flex flex-col gap-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="text-base font-medium text-ink">{t(`track.issue.category.${categoryWord(c.category)}`)}</h3><p className="m-tnum text-sm text-ink-subtle">{t("track.support.opened", { time: at(c.opened_at) })}</p></div>
        <StatusChip tone={c.status === "OPEN" ? "warning" : "success"}>{t(`track.support.state.${c.status}`)}</StatusChip>
      </div>
      {c.description ? <p className="text-base break-words whitespace-pre-wrap text-ink">{c.description}</p> : null}
      {c.messages.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {c.messages.map((m) => (
            <li key={m.id} className={`flex max-w-[92%] flex-col gap-1 rounded-lg px-4 py-3 ${m.from_us ? "self-start rounded-bl-[4px] bg-sunken" : "self-end rounded-br-[4px] bg-accent-wash"}`}>
              <p className="text-base break-words whitespace-pre-wrap text-ink">{m.body}</p>
              <p className="m-tnum text-sm text-ink-muted">{t(m.from_us ? "track.support.us" : "track.support.you")} · <time dateTime={m.sent_at}>{at(m.sent_at)}</time></p>
            </li>
          ))}
        </ol>
      ) : c.status === "OPEN" ? <p className="text-sm text-ink-muted">{t("track.support.waiting")}</p> : null}
      {c.may_reply ? <Answer c={c} {...rest} /> : null}
    </li>
  );
}

export function SupportConversation(props: Props) {
  const t = useT();
  return (
    <section aria-labelledby="support-title" className="flex flex-col gap-3">
      <h2 id="support-title" className="font-display text-[22px] font-medium text-ink">{t("track.support.title")}</h2>
      <ul className="flex flex-col gap-4">{(props.thread.cases ?? []).map((c) => <OneCase key={c.id} c={c} {...props} />)}</ul>
    </section>
  );
}
