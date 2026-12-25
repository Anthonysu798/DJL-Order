// The conversation itself. Answers are shown as plain text: whatever the model writes, nothing in it becomes a link
// or markup. The last twelve turns travel with each question; the server keeps none of them.
"use client";
import type { AssistantAnswer, AssistantTurn } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Banner, Button, Panel } from "@maple/ui";
import { useEffect, useRef, useState } from "react";
import { TextArea, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, ConsoleEmpty } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

interface Turn extends AssistantTurn { readonly id: number; readonly answer?: AssistantAnswer }
const SUGGESTIONS = ["attention", "slow", "switches"] as const;
const KEEP_TURNS = 12;

function Bubble({ turn }: { readonly turn: Turn }) {
  const t = useT();
  const locale = useLocale();
  const mine = turn.role === "user";
  const a = turn.answer;
  return (
    <li className={`flex max-w-[68ch] flex-col gap-1 rounded-lg px-4 py-3 ${mine ? "self-end rounded-br-[4px] bg-sunken" : "self-start rounded-bl-[4px] border border-line bg-surface"}`}>
      <p className="text-[15px] leading-6 break-words whitespace-pre-wrap text-ink">{turn.text}</p>
      {a && a.outcome !== "ANSWERED" ? <p className="text-sm text-warning-ink">{t(`staffConsole.assistant.outcome.${a.outcome}`)}</p> : null}
      <p className="m-tnum text-sm text-ink-subtle">
        {mine ? t("staffConsole.assistant.you") : t("staffConsole.assistant.it")}
        {a ? <> · {t("staffConsole.assistant.asOf", { time: formatClock(a.as_of, locale, ADMIN_TIME_ZONE) })}</> : null}
      </p>
    </li>
  );
}

export function AssistantChat({ practice }: { readonly practice: boolean }) {
  const t = useT();
  const action = useAdminAction();
  const [turns, setTurns] = useState<readonly Turn[]>([]);
  const [draft, setDraft] = useState("");
  const next = useRef(1);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [turns.length, action.busy]);

  const ask = async (question: string) => {
    const text = question.trim();
    if (!text || action.busy) return;
    const history = turns.slice(-KEEP_TURNS).map(({ role, text: said }) => ({ role, text: said }));
    setTurns((all) => [...all, { id: next.current++, role: "user", text }]);
    setDraft("");
    const ok = await action.run(async () => {
      const answer = await apiCall<AssistantAnswer>("POST", "/v1/admin/assistant/ask", { question: text, history });
      const said = answer.answer || t(`staffConsole.assistant.outcome.${answer.outcome === "ANSWERED" ? "EMPTY" : answer.outcome}`);
      setTurns((all) => [...all, { id: next.current++, role: "assistant", text: said, answer }]);
    });
    if (!ok) { setTurns((all) => all.slice(0, -1)); setDraft(text); } // the question goes back in the box, to send again
  };

  return (
    <Panel title={t("staffConsole.assistant.conversation")} bodyClassName="flex flex-col gap-5"
      actions={turns.length ? <Button variant="ghost" size="sm" onClick={() => setTurns([])} disabled={action.busy}>{t("staffConsole.assistant.clear")}</Button> : null}>
      {practice ? <Banner tone="info">{t("staffConsole.assistant.practice")}</Banner> : null}
      {turns.length === 0 ? (
        <ConsoleEmpty art="ticket" title={t("staffConsole.assistant.empty.title")} body={t("staffConsole.assistant.empty.body")}
          action={<div className="flex flex-wrap justify-center gap-2">{SUGGESTIONS.map((k) => (
            <Button key={k} variant="secondary" size="sm" onClick={() => void ask(t(`staffConsole.assistant.suggest.${k}`))}>{t(`staffConsole.assistant.suggest.${k}`)}</Button>
          ))}</div>} />
      ) : (
        <ol role="log" aria-live="polite" aria-label={t("staffConsole.assistant.conversation")} className="flex flex-col gap-3">
          {turns.map((turn) => <Bubble key={turn.id} turn={turn} />)}
          {action.busy ? <li className="self-start rounded-lg border border-line px-4 py-3 text-sm text-ink-subtle" role="status">{t("staffConsole.assistant.busy")}</li> : null}
        </ol>
      )}
      <div ref={end} />
      <form className="flex flex-col gap-3 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); void ask(draft); }}>
        {action.error ? <Banner tone="danger">{action.error}</Banner> : null}
        <TextArea label={t("staffConsole.assistant.write")} hint={t("staffConsole.assistant.hint")} value={draft} max={1000} onChange={setDraft} />
        <Button type="submit" variant="primary" className="w-fit" busy={action.busy} disabled={!draft.trim()}>{t("staffConsole.assistant.send")}</Button>
      </form>
    </Panel>
  );
}
