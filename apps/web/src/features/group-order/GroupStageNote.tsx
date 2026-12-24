// What happens to the order once choosing is over. The ready time is the one thing to read across a room.
"use client";
import type { JoinedGroup } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";

export function GroupStageNote({ group }: { readonly group: JoinedGroup }) {
  const t = useT();
  const locale = useLocale();
  const organizer = group.organizer_name;
  const text = {
    OPEN: null,
    CLOSED: { title: t("group.friend.closedTitle"), body: t("group.friend.closedBody", { organizer }) },
    PAYING: { title: t("group.friend.payingTitle", { organizer }), body: t("group.friend.payingBody") },
    ORDERED: { title: t("group.friend.orderedTitle"), body: group.ready_at ? null : t("group.friend.orderedWait") },
    NOT_ORDERED: { title: t("group.friend.notOrderedTitle"), body: t("group.friend.notOrderedBody", { organizer }) },
  }[group.stage];
  return (
    <div role="status">
      {text ? (
        <div className="mt-6 border-y border-line py-5">
          <p className="text-xl leading-7 font-bold text-ink">{text.title}</p>
          {group.ready_at ? <p className="m-tnum mt-1 text-[32px] leading-10 font-bold text-ink sm:text-[44px] sm:leading-[52px]">{t("group.friend.orderedReady", { time: formatClock(new Date(group.ready_at), locale, group.store.timezone) })}</p> : null}
          {text.body ? <p className="mt-1 text-[15px] text-ink-muted">{text.body}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
