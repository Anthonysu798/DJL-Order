// "Order together" on the cart page (03 CART-015): start it, share the link, see who is done, and stop the choosing.
"use client";
import type { HostedGroup } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, HourglassIcon, Icon, RefreshIcon, Settings01Icon, UserGroupIcon } from "@maple/ui";
import { useId, useState } from "react";
import { GroupForm } from "./GroupForm.tsx";
import { NewLink } from "./NewLink.tsx";
import { PeopleList } from "./PeopleList.tsx";
import { ShareLink } from "./ShareLink.tsx";
import type { HostedGroupFlow } from "./useHostedGroup.ts";
import "./styles/host.css";

const MORE_MINUTES = 30;

function Running({ flow, group, store }: { readonly flow: HostedGroupFlow; readonly group: HostedGroup; readonly store: string }) {
  const t = useT();
  const locale = useLocale();
  const [asking, setAsking] = useState<"settings" | "link" | null>(null);
  const open = group.state === "OPEN";
  const ask = (what: "settings" | "link") => { flow.clear(); setAsking(what); };
  return (
    <div className="gh-body">
      <div>
        <p role="status" className="gh-st"><span className={open ? "dot live" : "dot off"} aria-hidden="true" />{open ? t("group.host.until", { time: formatClock(new Date(group.closes_at), locale, group.timezone) }) : t("group.host.closed")}</p>
        {group.limit_cents !== null ? <p className="m gh-lim">{t("group.host.limitIs", { amount: formatCents(group.limit_cents, locale) })}</p> : null}
      </div>
      {open ? (flow.link ? <ShareLink link={flow.link} store={store} /> : <p className="gh-gone">{t("group.host.linkGone")}</p>) : null}
      <PeopleList flow={flow} group={group} />
      {flow.problem && asking !== "settings" ? <p className="alert" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{t(flow.problem)}</span></p> : null}
      <div className="gh-acts">
        {open ? <button type="button" className="btn w d press" disabled={flow.busy} onClick={() => void flow.update({ closed: true })}>{t("group.host.stop")}</button>
          : <button type="button" className="btn w d press" disabled={flow.busy} onClick={() => void flow.update({ closes_in_minutes: MORE_MINUTES })}>{t("group.host.again")}</button>}
        <button type="button" className="btn wb-ghost press" disabled={flow.busy} onClick={() => ask("settings")}><Icon icon={Settings01Icon} className="i" />{t("group.host.settings")}</button>
        <button type="button" className="btn wb-ghost press" disabled={flow.busy} onClick={() => ask("link")}><Icon icon={RefreshIcon} className="i" />{t("group.host.newLink")}</button>
      </div>
      {asking === "settings" ? <GroupForm flow={flow} group={group} onClose={() => setAsking(null)} /> : null}
      {asking === "link" ? <NewLink flow={flow} group={group} onClose={() => setAsking(null)} /> : null}
    </div>
  );
}

/** Nothing at all while it isn't known, or where group orders are switched off. */
export function GroupPanel({ flow, store }: { readonly flow: HostedGroupFlow; readonly store: string }) {
  const t = useT();
  const titleId = useId();
  const [starting, setStarting] = useState(false);
  if (flow.group) {
    return (
      <section className="wb-card wb-pad gh" aria-labelledby={titleId}>
        <div className="gh-h"><span className="wb-ic" aria-hidden="true"><Icon icon={UserGroupIcon} className="i" /></span><h2 id={titleId}>{t("group.host.title")}</h2></div>
        <Running flow={flow} group={flow.group} store={store} />
      </section>
    );
  }
  if (!flow.offered) return null;
  return (
    <section className="wb-card gh" aria-labelledby={titleId}>
      <div className="wb-row gh-row">
        <span className="wb-ic" aria-hidden="true"><Icon icon={UserGroupIcon} className="i" /></span>
        <div className="wb-tx"><h2 id={titleId}>{t("group.host.title")}</h2><span>{t("group.host.lead")}</span></div>
        <div className="wb-acts"><button type="button" className="btn plate press" onClick={() => { flow.clear(); setStarting(true); }}><Icon icon={UserGroupIcon} className="i" />{t("group.host.start")}</button></div>
      </div>
      {starting ? <GroupForm flow={flow} group={null} onClose={() => setStarting(false)} /> : null}
    </section>
  );
}

/** Beside the way to checkout: paying now ends the choosing for these friends. */
export function StillChoosing({ group }: { readonly group: HostedGroup | null }) {
  const t = useT();
  const count = group?.state === "OPEN" ? group.people.filter((p) => !p.done).length : 0;
  return count > 0 ? <p className="gh-wait"><Icon icon={HourglassIcon} className="i s" /><span>{t("group.host.waiting", { count })}</span></p> : null;
}
