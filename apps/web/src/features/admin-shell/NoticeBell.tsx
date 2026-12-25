// The bell: what waits for a person, newest first. Unread is a dot; opening one marks it read on this device.
"use client";
import { formatClock, formatDay, useLocale, useT } from "@maple/i18n";
import { AlertIcon, BellIcon, cx, Icon, StoreIcon, SupportIcon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import { Popover } from "radix-ui";
import { useState } from "react";
import { ADMIN_TIME_ZONE } from "./navigation.ts";
import type { Notice } from "./notices.ts";
import { useRead } from "./useRead.ts";

const GLYPH: Record<Notice["kind"], IconGlyph> = { exception: AlertIcon, case: SupportIcon, store: StoreIcon };

function Row({ notice, unread, onOpen }: { readonly notice: Notice; readonly unread: boolean; readonly onOpen: () => void }) {
  const t = useT();
  const locale = useLocale();
  const title = notice.kind === "exception" ? t(`admin.exceptions.type.${notice.type}`) : notice.kind === "case" ? t(`tools.support.category.${notice.category}`) : notice.place;
  const about = notice.kind === "store" ? t("staffConsole.notices.review") : notice.kind === "case" ? t("staffConsole.notices.reply") : notice.place;
  const sameDay = formatDay(notice.at, locale, ADMIN_TIME_ZONE) === formatDay(new Date(), locale, ADMIN_TIME_ZONE);
  return (
    <li>
      <Link href={notice.href} onClick={onOpen} className="flex items-start gap-3 px-4 py-3 transition-colors duration-100 hover:bg-sunken focus-visible:-outline-offset-2">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-sm bg-sunken text-ink-muted"><Icon icon={GLYPH[notice.kind]} size={16} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cx("truncate text-sm text-ink", unread && "font-medium")}>{title}</span>
            {notice.urgent ? <span className="shrink-0 text-xs font-medium text-danger">{t("staffConsole.notices.urgent")}</span> : null}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-ink-subtle">
            {about}{notice.kind !== "store" && notice.kind !== "exception" && notice.place ? ` · ${notice.place}` : ""}{notice.kind !== "store" && notice.code ? <> · <span className="m-code">{notice.code}</span></> : null}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
          {notice.at ? <time dateTime={notice.at} className="m-tnum text-xs text-ink-subtle">{sameDay ? formatClock(notice.at, locale, ADMIN_TIME_ZONE) : formatDay(notice.at, locale, ADMIN_TIME_ZONE)}</time> : null}
          {unread ? <span aria-hidden className="size-2 rounded-full bg-danger" /> : null}
        </span>
      </Link>
    </li>
  );
}

export function NoticeBell({ notices }: { readonly notices: readonly Notice[] }) {
  const t = useT();
  const { read, mark } = useRead();
  const [open, setOpen] = useState(false);
  const [only, setOnly] = useState(false);
  const unread = notices.filter((n) => !read.has(n.id));
  const shown = only ? unread : notices;
  const tab = (on: boolean) => cx("min-h-9 rounded-full px-3 text-sm transition-colors duration-100 pointer-coarse:min-h-11", on ? "bg-ink text-bg" : "text-ink-muted hover:bg-sunken hover:text-ink");
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={unread.length ? t("staffConsole.notices.unreadCount", { quantity: unread.length }) : t("staffConsole.notices.title")}
        className="relative grid size-11 shrink-0 place-items-center rounded-full text-ink-muted transition-colors duration-100 hover:bg-sunken hover:text-ink data-[state=open]:bg-sunken data-[state=open]:text-ink">
        <Icon icon={BellIcon} size={20} />
        {unread.length ? <span aria-hidden className="absolute top-2.5 right-2.5 size-2 rounded-full bg-danger ring-2 ring-surface" /> : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="m-menu z-50 flex max-h-[min(72dvh,560px)] w-[min(400px,calc(100vw-24px))] flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-pop outline-none">
          <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3">
            <h2 className="text-[15px] font-medium text-ink">{t("staffConsole.notices.title")}</h2>
            <button type="button" disabled={unread.length === 0} onClick={() => mark(unread.map((n) => n.id))}
              className="-mr-2 min-h-9 rounded-sm px-2 text-sm text-ink-muted transition-colors duration-100 hover:text-ink disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11">{t("staffConsole.notices.markAll")}</button>
          </header>
          <div className="flex shrink-0 gap-1 border-b border-line px-3 pt-1 pb-3">
            <button type="button" aria-pressed={!only} onClick={() => setOnly(false)} className={tab(!only)}>{t("staffConsole.notices.all")}</button>
            <button type="button" aria-pressed={only} onClick={() => setOnly(true)} className={tab(only)}>{t("staffConsole.notices.unread")}{unread.length ? <span className="m-tnum ml-1.5 opacity-80">{unread.length}</span> : null}</button>
          </div>
          {shown.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[15px] font-medium text-ink">{t(only && notices.length ? "staffConsole.notices.emptyUnread" : "staffConsole.notices.empty")}</p>
              <p className="mx-auto mt-1 max-w-[34ch] text-sm text-ink-subtle">{t("staffConsole.notices.emptyBody")}</p>
            </div>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
              {shown.map((n) => <Row key={n.id} notice={n} unread={!read.has(n.id)} onOpen={() => { mark([n.id]); setOpen(false); }} />)}
              <li className="px-4 py-3 text-center text-xs text-ink-subtle">{t("staffConsole.notices.end")}</li>
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
