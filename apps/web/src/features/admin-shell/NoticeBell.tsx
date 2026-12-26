// The bell: the console's inbox (09 §17). What happened that this person's role should know about, newest first, kept
// by the server for 30 days. Unread is a dot; opening a notice, or pressing its dot, marks it read for this person on
// every device.
"use client";
import type { StaffNotice } from "@maple/contracts";
import { formatClock, formatDay, useLocale, useT } from "@maple/i18n";
import { AccountIcon, AlertIcon, BellIcon, cx, FeesIcon, Icon, StoreIcon, SupportIcon, SwitchIcon, TeamIcon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import { Popover } from "radix-ui";
import { useState } from "react";
import { hrefOf, MANY } from "./inbox.ts";
import { ADMIN_TIME_ZONE } from "./navigation.ts";
import { wordsOf } from "./noticeWords.ts";
import { useInbox, type InboxState } from "./useInbox.ts";

const GLYPH: Record<StaffNotice["kind"], IconGlyph> = {
  EXCEPTION_OPENED: AlertIcon, CASE_OPENED: SupportIcon, CASE_REPLIED: SupportIcon, STORE_SUBMITTED: StoreIcon, SWITCH_ON: SwitchIcon, SWITCH_OFF: SwitchIcon,
  STAFF_GRANTED: TeamIcon, STAFF_ROLE_CHANGED: TeamIcon, STAFF_REVOKED: TeamIcon, ROLE_YOURS: AccountIcon, FEE_PROPOSED: FeesIcon,
};
const quiet = "text-sm text-ink-muted transition-colors duration-100 hover:text-ink disabled:pointer-events-none disabled:opacity-50";

function Row({ notice, onOpen, onRead }: { readonly notice: StaffNotice; readonly onOpen: () => void; readonly onRead: () => void }) {
  const t = useT();
  const locale = useLocale();
  const words = wordsOf(notice, t);
  const sameDay = formatDay(notice.created_at, locale, ADMIN_TIME_ZONE) === formatDay(new Date(), locale, ADMIN_TIME_ZONE);
  const mark = t("inbox.markOne", { title: words.title });
  return (
    <li className="flex items-stretch">
      <Link href={hrefOf(notice)} onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 py-3 pr-1 pl-4 transition-colors duration-100 hover:bg-sunken focus-visible:-outline-offset-2">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-sm bg-sunken text-ink-muted"><Icon icon={GLYPH[notice.kind]} size={16} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cx("truncate text-sm text-ink", !notice.read && "font-medium")}>{words.title}</span>
            {notice.urgent ? <span className="shrink-0 text-xs font-medium text-danger">{t("staffConsole.notices.urgent")}</span> : null}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-ink-subtle">
            {words.about.join(" · ")}{words.code ? <>{words.about.length ? " · " : ""}<span className="m-code">{words.code}</span></> : null}
          </span>
        </span>
        <time dateTime={notice.created_at} className="m-tnum shrink-0 pt-0.5 text-xs text-ink-subtle">
          {sameDay ? formatClock(notice.created_at, locale, ADMIN_TIME_ZONE) : formatDay(notice.created_at, locale, ADMIN_TIME_ZONE)}
        </time>
      </Link>
      {notice.read ? <span aria-hidden className="w-4 shrink-0" /> : (
        <button type="button" onClick={onRead} aria-label={mark} title={mark} className="grid w-9 shrink-0 place-items-center transition-colors duration-100 hover:bg-sunken focus-visible:-outline-offset-2 pointer-coarse:w-11">
          <span aria-hidden className="size-2 rounded-full bg-danger" />
        </button>
      )}
    </li>
  );
}

function Older({ box }: { readonly box: InboxState }) {
  const t = useT();
  return <button type="button" disabled={box.loadingOlder} onClick={box.older} className={cx("min-h-9 rounded-sm px-3 pointer-coarse:min-h-11", quiet)}>{t(box.loadingOlder ? "common.states.loading" : "inbox.more")}</button>;
}

function Body({ box, shown, onClose }: { readonly box: InboxState; readonly shown: readonly StaffNotice[]; readonly onClose: () => void }) {
  const t = useT();
  if (shown.length === 0 && box.status !== "ready") {
    return box.status === "loading" ? <p role="status" className="px-4 py-10 text-center text-sm text-ink-subtle">{t("common.states.loading")}</p> : (
      <div role="alert" className="px-4 py-10 text-center">
        <p className="text-[15px] font-medium text-ink">{t("inbox.failed")}</p>
        <p className="mx-auto mt-1 max-w-[34ch] text-sm text-ink-subtle">{t("inbox.failedBody")}</p>
        <button type="button" onClick={box.refresh} className={cx("mt-3 min-h-9 rounded-sm px-3 underline underline-offset-4 pointer-coarse:min-h-11", quiet)}>{t("common.actions.retry")}</button>
      </div>
    );
  }
  // Everything on this page of Unread was just marked read, and there is more behind it.
  if (shown.length === 0 && box.inbox.next) return <div className="px-4 py-10 text-center"><Older box={box} /></div>;
  if (shown.length === 0) {
    return (
      <div className="px-4 py-10 text-center">
        <p className="text-[15px] font-medium text-ink">{t(box.view === "UNREAD" ? "staffConsole.notices.emptyUnread" : "staffConsole.notices.empty")}</p>
        <p className="mx-auto mt-1 max-w-[34ch] text-sm text-ink-subtle">{t("inbox.emptyBody")}</p>
      </div>
    );
  }
  return (
    <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
      {shown.map((n) => <Row key={n.id} notice={n} onRead={() => box.markOne(n.id)} onOpen={() => { if (!n.read) box.markOne(n.id); onClose(); }} />)}
      <li className="px-4 py-2 text-center text-xs text-ink-subtle">
        {box.inbox.next
          ? <Older box={box} />
          : <span className="block py-1">{t("staffConsole.notices.end")}</span>}
      </li>
    </ul>
  );
}

export function NoticeBell() {
  const t = useT();
  const box = useInbox();
  const [open, setOpen] = useState(false);
  const { unread, notices } = box.inbox;
  const only = box.view === "UNREAD";
  const shown = only ? notices.filter((n) => !n.read) : notices; // read a moment ago: gone from Unread at once
  const tab = (on: boolean) => cx("min-h-9 rounded-full px-3 text-sm transition-colors duration-100 pointer-coarse:min-h-11", on ? "bg-ink text-bg" : "text-ink-muted hover:bg-sunken hover:text-ink");
  const label = unread >= MANY ? t("inbox.unreadMany") : unread ? t("staffConsole.notices.unreadCount", { quantity: unread }) : t("staffConsole.notices.title");
  return (
    <Popover.Root open={open} onOpenChange={(next) => { setOpen(next); if (next) box.refresh(); }}>
      <Popover.Trigger aria-label={label}
        className="relative grid size-11 shrink-0 place-items-center rounded-full text-ink-muted transition-colors duration-100 hover:bg-sunken hover:text-ink data-[state=open]:bg-sunken data-[state=open]:text-ink">
        <Icon icon={BellIcon} size={20} />
        {unread ? <span aria-hidden className="absolute top-2.5 right-2.5 size-2 rounded-full bg-danger ring-2 ring-surface" /> : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="m-menu z-50 flex max-h-[min(72dvh,560px)] w-[min(400px,calc(100vw-24px))] flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-pop outline-none">
          <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3">
            <h2 className="text-[15px] font-medium text-ink">{t("staffConsole.notices.title")}</h2>
            <button type="button" disabled={unread === 0 || notices.length === 0} onClick={box.markAll} className={cx("-mr-2 min-h-9 rounded-sm px-2 pointer-coarse:min-h-11", quiet)}>{t("staffConsole.notices.markAll")}</button>
          </header>
          <div className="flex shrink-0 gap-1 border-b border-line px-3 pt-1 pb-3">
            <button type="button" aria-pressed={!only} onClick={() => box.show("ALL")} className={tab(!only)}>{t("staffConsole.notices.all")}</button>
            <button type="button" aria-pressed={only} onClick={() => box.show("UNREAD")} className={tab(only)}>
              {t("staffConsole.notices.unread")}{unread ? <span className="m-tnum ml-1.5 opacity-80">{unread >= MANY ? t("inbox.many") : unread}</span> : null}
            </button>
          </div>
          <Body box={box} shown={shown} onClose={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
