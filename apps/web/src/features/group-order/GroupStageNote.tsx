// What happens to the order once choosing is over. The ready time is the one thing to read across a room.
"use client";
import type { GroupStage, JoinedGroup } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Alert02Icon, CheckmarkCircle02Icon, CreditCardIcon, HourglassIcon, Icon, type IconGlyph } from "@maple/ui";

type Over = Exclude<GroupStage, "OPEN">;
const LOOK: Readonly<Record<Over, { readonly icon: IconGlyph; readonly tone: string }>> = {
  CLOSED: { icon: HourglassIcon, tone: "go-stage" }, PAYING: { icon: CreditCardIcon, tone: "go-stage" },
  ORDERED: { icon: CheckmarkCircle02Icon, tone: "go-stage ok" }, NOT_ORDERED: { icon: Alert02Icon, tone: "go-stage no" },
};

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
  const look = group.stage === "OPEN" ? null : LOOK[group.stage];
  return (
    <div role="status">
      {text && look ? (
        <div className={look.tone}>
          <span className="wb-ic" aria-hidden="true"><Icon icon={look.icon} className="i" /></span>
          <div className="go-stage-tx">
            <p className="go-stage-t">{text.title}</p>
            {group.ready_at ? <p className="go-stage-big">{t("group.friend.orderedReady", { time: formatClock(new Date(group.ready_at), locale, group.store.timezone) })}</p> : null}
            {text.body ? <p className="go-stage-b">{text.body}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
