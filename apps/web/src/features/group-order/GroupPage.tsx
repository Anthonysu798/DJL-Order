// /g/[id] (03 CART-015): what a friend sees behind the link of a group order. No account, no price of the whole order, and
// nothing about where it goes or who pays with what.
"use client";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Alert02Icon, Clock01Icon, Icon, LinkOffIcon, OfflineIcon, RefreshIcon, UserGroupIcon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { useOnline } from "../connectivity/index.ts";
import { EveryoneList } from "./EveryoneList.tsx";
import { GroupMenu } from "./GroupMenu.tsx";
import { canChoose } from "./groupModel.ts";
import { GroupStageNote } from "./GroupStageNote.tsx";
import { JoinForm } from "./JoinForm.tsx";
import { useJoinedGroup, type GroupPageState } from "./useJoinedGroup.ts";
import { YourDishes } from "./YourDishes.tsx";
import "./styles/group.css";

type Flow = ReturnType<typeof useJoinedGroup>;
type Joined = Extract<GroupPageState, { kind: "joined" }>;

function JoinedPage({ flow, state }: { readonly flow: Flow; readonly state: Joined }) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const { group, stale } = state;
  const open = canChoose(group);
  return (
    <main id="main" className="main">
      {!online ? <div className="go-notes"><div className="go-note"><span className="st" aria-hidden="true"><Icon icon={OfflineIcon} className="i" /></span><p>{t("group.errors.offline")}</p></div></div>
        : stale ? <div className="go-notes"><div className="go-note"><span className="st" aria-hidden="true"><Icon icon={RefreshIcon} className="i" /></span><p>{t("group.friend.stale")}</p></div></div> : null}
      <header className="go-head rise">
        <span className="wb-tag g"><Icon icon={UserGroupIcon} className="i" />{t("groupOrder.title")}</span>
        <h1>{group.store.name}</h1>
        {open ? <p className="go-sub"><Icon icon={Clock01Icon} className="i s" />{t("group.friend.until", { time: formatClock(new Date(group.closes_at), locale, group.store.timezone) })}</p> : null}
      </header>
      <GroupStageNote group={group} />
      <div className={open ? "go-cols" : "go-cols solo"}>
        <div className="go-side">
          <YourDishes flow={flow} state={state} />
          <EveryoneList group={group} />
        </div>
        {open ? <GroupMenu store={group.store} busy={flow.busy} problem={flow.problem} onChange={flow.change} onClear={flow.clear} /> : null}
      </div>
    </main>
  );
}

/** Grey blocks in the shape of the page, so nothing moves when the group order arrives. */
function Loading() {
  const t = useT();
  return (
    <main id="main" className="main" aria-busy="true">
      <p role="status" className="cx-sr">{t("group.friend.loading")}</p>
      <div className="go-head" aria-hidden="true"><span className="sk go-sk-tag" /><span className="sk go-sk-h" /><span className="sk t go-sk-p" /></div>
      <div className="go-cols" aria-hidden="true">
        <div className="go-side"><span className="sk go-sk-card" /><span className="sk go-sk-card" /></div>
        <div className="go-menu"><div className="go-sk-items"><span className="sk" /><span className="sk" /><span className="sk" /><span className="sk" /></div></div>
      </div>
    </main>
  );
}

function Message({ icon, title, body, action }: { readonly icon: IconGlyph; readonly title: string; readonly body: string; readonly action: ReactNode }) {
  return (
    <main id="main" className="main">
      <div className="go-blank rise">
        <span className="wb-ic" aria-hidden="true"><Icon icon={icon} className="i" /></span>
        <h1>{title}</h1>
        <p>{body}</p>
        {action}
      </div>
    </main>
  );
}

export function GroupPage({ id }: { readonly id: string }) {
  const t = useT();
  const flow = useJoinedGroup(id);
  const { state } = flow;
  switch (state.kind) {
    case "loading": return <Loading />;
    case "invited": return <JoinForm invitation={state.invitation} busy={flow.busy} problem={flow.problem} onJoin={(name) => void flow.join(name)} />;
    case "joined": return <JoinedPage flow={flow} state={state} />;
    case "error": return <Message icon={Alert02Icon} title={t("group.friend.errorTitle")} body={t("group.friend.errorBody")} action={<button type="button" className="btn k d lg press" onClick={() => void flow.open()}>{t("common.actions.retry")}</button>} />;
    case "invalid": return <Message icon={LinkOffIcon} title={t("group.friend.invalidTitle")} body={t("group.friend.invalidBody")} action={<Link href="/search" className="btn w d lg press">{t("group.friend.browse")}</Link>} />;
  }
}
