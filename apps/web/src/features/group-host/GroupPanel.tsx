// "Order together" on the cart page (03 CART-015): start it, share the link, see who is done, and stop the choosing.
"use client";
import type { HostedGroup } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { Button, Notice, Section } from "@maple/ui";
import { useState } from "react";
import { GroupForm } from "./GroupForm.tsx";
import { NewLink } from "./NewLink.tsx";
import { PeopleList } from "./PeopleList.tsx";
import { ShareLink } from "./ShareLink.tsx";
import type { HostedGroupFlow } from "./useHostedGroup.ts";

const MORE_MINUTES = 30;

function Running({ flow, group, store }: { readonly flow: HostedGroupFlow; readonly group: HostedGroup; readonly store: string }) {
  const t = useT();
  const locale = useLocale();
  const [asking, setAsking] = useState<"settings" | "link" | null>(null);
  const open = group.state === "OPEN";
  const ask = (what: "settings" | "link") => { flow.clear(); setAsking(what); };
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p role="status" className="text-[15px] text-ink">{open ? t("group.host.until", { time: formatClock(new Date(group.closes_at), locale, group.timezone) }) : t("group.host.closed")}</p>
        {group.limit_cents !== null ? <p className="m-tnum text-sm text-ink-subtle">{t("group.host.limitIs", { amount: formatCents(group.limit_cents, locale) })}</p> : null}
      </div>
      {open ? (flow.link ? <ShareLink link={flow.link} store={store} /> : <p className="text-[15px] text-ink-muted">{t("group.host.linkGone")}</p>) : null}
      <PeopleList flow={flow} group={group} />
      {flow.problem && asking !== "settings" ? <Notice tone="danger" role="alert">{t(flow.problem)}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        {open ? <Button shape="key" className="min-h-11" disabled={flow.busy} onClick={() => void flow.update({ closed: true })}>{t("group.host.stop")}</Button>
          : <Button shape="key" className="min-h-11" disabled={flow.busy} onClick={() => void flow.update({ closes_in_minutes: MORE_MINUTES })}>{t("group.host.again")}</Button>}
        <Button variant="ghost" shape="key" className="min-h-11" disabled={flow.busy} onClick={() => ask("settings")}>{t("group.host.settings")}</Button>
        <Button variant="ghost" shape="key" className="min-h-11" disabled={flow.busy} onClick={() => ask("link")}>{t("group.host.newLink")}</Button>
      </div>
      {asking === "settings" ? <GroupForm flow={flow} group={group} onClose={() => setAsking(null)} /> : null}
      {asking === "link" ? <NewLink flow={flow} group={group} onClose={() => setAsking(null)} /> : null}
    </div>
  );
}

/** Nothing at all while it isn't known, or where group orders are switched off. */
export function GroupPanel({ flow, store }: { readonly flow: HostedGroupFlow; readonly store: string }) {
  const t = useT();
  const [starting, setStarting] = useState(false);
  if (flow.group) return <Section title={t("group.host.title")}><Running flow={flow} group={flow.group} store={store} /></Section>;
  if (!flow.offered) return null;
  return (
    <Section title={t("group.host.title")} description={t("group.host.lead")}>
      <Button shape="key" className="min-h-11" onClick={() => { flow.clear(); setStarting(true); }}>{t("group.host.start")}</Button>
      {starting ? <GroupForm flow={flow} group={null} onClose={() => setStarting(false)} /> : null}
    </Section>
  );
}

/** Beside the way to checkout: paying now ends the choosing for these friends. */
export function StillChoosing({ group }: { readonly group: HostedGroup | null }) {
  const t = useT();
  const count = group?.state === "OPEN" ? group.people.filter((p) => !p.done).length : 0;
  return count > 0 ? <Notice>{t("group.host.waiting", { count })}</Notice> : null;
}
