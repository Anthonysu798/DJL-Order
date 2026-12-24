// /g/[id] (03 CART-015): what a friend sees behind the link of a group order. No account, no price of the whole order, and
// nothing about where it goes or who pays with what.
"use client";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { AlertIcon, AmountRow, Blank, Button, buttonVariants, Notice, Section, Skeleton, SwitchRow } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { useOnline } from "../connectivity/index.ts";
import { PAGE_TITLE, PLAIN_WIDTH } from "../plain-page/index.ts";
import { CartLines } from "../shop-cart/index.ts";
import { EveryoneList } from "./EveryoneList.tsx";
import { GroupMenu } from "./GroupMenu.tsx";
import { canChoose } from "./groupModel.ts";
import { GroupStageNote } from "./GroupStageNote.tsx";
import { JoinForm } from "./JoinForm.tsx";
import { useJoinedGroup, type GroupPageState } from "./useJoinedGroup.ts";

type Flow = ReturnType<typeof useJoinedGroup>;
type Joined = Extract<GroupPageState, { kind: "joined" }>;

function YourDishes({ flow, state }: { readonly flow: Flow; readonly state: Joined }) {
  const t = useT();
  const locale = useLocale();
  const { group } = state;
  const open = canChoose(group);
  const total = formatCents(group.you.subtotal_cents, locale);
  return (
    <Section title={t("group.friend.yours")}>
      {group.lines.length === 0 ? <p className="text-[15px] text-ink-muted">{t("group.friend.none")}{open ? ` ${t("group.friend.choose")}` : ""}</p> : (
        <>
          <CartLines lines={group.lines} busy={flow.busy} onEdit={open ? (op) => { if (op.op === "set_quantity" || op.op === "remove") void flow.change([op]); } : null} />
          <dl className="mt-3"><AmountRow label={t("group.friend.yoursTotal")} value={total} /></dl>
        </>
      )}
      {open && group.limit_cents !== null ? <p className="m-tnum mt-2 text-sm text-ink-subtle">{t("group.friend.limitLeft", { amount: total, limit: formatCents(group.limit_cents, locale) })}</p> : null}
      {flow.problem ? <Notice tone="danger" role="alert" className="mt-4">{t(flow.problem)}</Notice> : null}
      {open ? <SwitchRow className="mt-5" label={t("group.friend.imDone")} hint={t("group.friend.imDoneHint", { organizer: group.organizer_name })} checked={group.you.done} disabled={flow.busy} onChange={(on) => void flow.setDone(on)} /> : null}
    </Section>
  );
}

function JoinedPage({ flow, state }: { readonly flow: Flow; readonly state: Joined }) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const { group, stale } = state;
  const open = canChoose(group);
  return (
    <main id="main" className={`${PLAIN_WIDTH} flex-1 pt-8 pb-20 sm:pt-12`}>
      {!online ? <Notice tone="offline" className="mb-6">{t("group.errors.offline")}</Notice> : stale ? <Notice tone="warning" className="mb-6">{t("group.friend.stale")}</Notice> : null}
      <h1 className={PAGE_TITLE}>{group.store.name}</h1>
      {open ? <p className="m-tnum mt-1 text-base text-ink-muted">{t("group.friend.until", { time: formatClock(new Date(group.closes_at), locale, group.store.timezone) })}</p> : null}
      <GroupStageNote group={group} />
      <div className="mt-8 flex flex-col gap-10 md:grid md:grid-cols-[minmax(0,1fr)_380px] md:gap-16">
        <YourDishes flow={flow} state={state} />
        <EveryoneList group={group} />
      </div>
      {open ? <GroupMenu store={group.store} busy={flow.busy} problem={flow.problem} onChange={flow.change} onClear={flow.clear} /> : null}
    </main>
  );
}

function Loading() {
  const t = useT();
  return (
    <main id="main" aria-busy className={`${PLAIN_WIDTH} flex-1 pt-8 sm:pt-12`}>
      <p role="status" className="sr-only">{t("group.friend.loading")}</p>
      <Skeleton className="h-10 w-3/4 max-w-[420px]" /><Skeleton className="mt-4 h-5 w-1/2 max-w-[280px]" /><Skeleton className="mt-8 h-40 max-w-[560px]" />
    </main>
  );
}

export function GroupPage({ id }: { readonly id: string }) {
  const t = useT();
  const flow = useJoinedGroup(id);
  const { state } = flow;
  const message = (body: ReactNode) => <main id="main" className={`${PLAIN_WIDTH} flex-1`}>{body}</main>;
  switch (state.kind) {
    case "loading": return <Loading />;
    case "invited": return <JoinForm invitation={state.invitation} busy={flow.busy} problem={flow.problem} onJoin={(name) => void flow.join(name)} />;
    case "joined": return <JoinedPage flow={flow} state={state} />;
    case "error": return message(<Blank page icon={AlertIcon} title={<h1>{t("group.friend.errorTitle")}</h1>} body={t("group.friend.errorBody")} action={<Button size="lg" shape="key" onClick={() => void flow.open()}>{t("common.actions.retry")}</Button>} />);
    case "invalid": return message(<Blank page icon={AlertIcon} title={<h1>{t("group.friend.invalidTitle")}</h1>} body={t("group.friend.invalidBody")} action={<Link href="/search" className={buttonVariants({ variant: "secondary", size: "lg", shape: "key" })}>{t("group.friend.browse")}</Link>} />);
  }
}
