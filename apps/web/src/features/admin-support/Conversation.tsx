// Three separate conversations on one case: with the customer, to the restaurant, and staff notes. The tab decides who
// reads what is written, and the button repeats it. Everyone's words are shown as plain text, never as links.
"use client";
import type { SupportCaseDetail, SupportMessage, SupportThread } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, Button, Panel, ViewPanel, ViewTabs } from "@maple/ui";
import { useRef, useState } from "react";
import { sayDone, TextArea, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

const THREADS = ["CUSTOMER", "RESTAURANT", "INTERNAL"] as const satisfies readonly SupportThread[];

function Message({ m }: { readonly m: SupportMessage }) {
  const t = useT();
  const locale = useLocale();
  const theirs = m.author === "CUSTOMER";
  return (
    <li className={`flex max-w-[62ch] flex-col gap-1 rounded-lg px-4 py-3 ${theirs ? "self-start rounded-bl-[4px] border border-line bg-surface" : "self-end rounded-br-[4px] bg-sunken"}`}>
      <p className="text-[15px] break-words whitespace-pre-wrap text-ink">{m.body}</p>
      <p className="m-tnum text-sm text-ink-subtle">{t(theirs ? "tools.support.customer" : m.mine ? "tools.support.you" : "tools.support.staff")} · <time dateTime={m.sent_at}>{formatScheduled(m.sent_at, locale, ADMIN_TIME_ZONE)}</time></p>
    </li>
  );
}

function blockedBecause(c: SupportCaseDetail, thread: SupportThread) {
  if (thread === "INTERNAL") return null;
  if (!c.order_id) return "tools.support.noOrderThread" as const;
  if (thread === "CUSTOMER" && c.category === "SAFETY") return "tools.support.noCustomerThread" as const;
  return c.status === "RESOLVED" || c.status === "CLOSED" ? "tools.support.closedThread" as const : null;
}

export function Conversation({ c, onChanged }: { readonly c: SupportCaseDetail; readonly onChanged: (c: SupportCaseDetail) => void }) {
  const t = useT();
  const action = useAdminAction();
  const [thread, setThread] = useState<SupportThread>(c.category === "SAFETY" ? "INTERNAL" : "CUSTOMER");
  const [drafts, setDrafts] = useState<Readonly<Record<SupportThread, string>>>({ CUSTOMER: "", RESTAURANT: "", INTERNAL: "" });
  const key = useRef(crypto.randomUUID()); // the same words sent twice arrive once
  const write = (text: string) => { key.current = crypto.randomUUID(); setDrafts((d) => ({ ...d, [thread]: text })); };
  const send = async () => {
    const sent = await action.run(async () => {
      onChanged(await apiCall<SupportCaseDetail>("POST", `/v1/admin/support/cases/${c.id}/messages`, { thread, body: drafts[thread].trim() }, { "Idempotency-Key": key.current }));
      write("");
    });
    if (sent) sayDone(t(`tools.support.sent.${thread}`));
  };
  const shown = c.messages.filter((m) => m.thread === thread);
  const blocked = blockedBecause(c, thread);
  return (
    <Panel title={t("tools.support.conversation")}>
      <ViewTabs label={t("tools.support.conversation")} value={thread} onValueChange={(v) => setThread(THREADS.find((x) => x === v) ?? "INTERNAL")}
        tabs={THREADS.map((v) => ({ value: v, label: t(`tools.support.thread.${v}`), count: c.messages.filter((m) => m.thread === v).length }))}>
        <ViewPanel value={thread} className="flex flex-col gap-5 pt-5 outline-none">
          {shown.length === 0 ? <p className="py-2 text-sm text-ink-subtle">{t("tools.support.noMessages")}</p> : <ol className="flex flex-col gap-3">{shown.map((m) => <Message key={m.id} m={m} />)}</ol>}
          {blocked ? <Banner>{t(blocked)}</Banner> : (
            <form className="flex flex-col gap-3 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              {action.error ? <Banner tone="danger">{action.error}</Banner> : null}
              <TextArea label={t(`tools.support.write.${thread}`)} hint={t(`tools.support.threadHint.${thread}`)} value={drafts[thread]} max={2000} onChange={write} />
              <Button type="submit" variant="primary" className="w-fit" busy={action.busy} disabled={!drafts[thread].trim()}>{t(`tools.support.send.${thread}`)}</Button>
            </form>
          )}
        </ViewPanel>
      </ViewTabs>
    </Panel>
  );
}
