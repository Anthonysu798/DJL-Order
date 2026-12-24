// The shared list: who is in, who is done and what they are having. Names and amounts only, no notes.
"use client";
import type { JoinedGroup } from "@maple/contracts";
import { formatList, useLocale, useT } from "@maple/i18n";
import { Section, StatusDot } from "@maple/ui";

export function EveryoneList({ group }: { readonly group: JoinedGroup }) {
  const t = useT();
  const locale = useLocale();
  const open = group.stage === "OPEN";
  return (
    <Section title={t("group.friend.everyone")}>
      <ul className="divide-y divide-line border-y border-line">
        {group.everyone.map((p) => {
          const about = p.you ? t("group.friend.you") : p.organizer ? t("group.friend.organizer") : null;
          return (
            <li key={`${p.organizer ? "o" : "f"}${p.name}`} className="py-3">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 text-[15px] font-medium break-words text-ink">{p.name}{about ? <span className="font-normal text-ink-subtle"> · {about}</span> : null}</span>
                {open && !p.organizer ? <span className="inline-flex items-center gap-1.5 text-sm text-ink-subtle"><StatusDot tone={p.done ? "success" : "neutral"} />{t(p.done ? "group.friend.done" : "group.friend.choosing")}</span> : null}
              </p>
              <p className="mt-0.5 text-sm break-words text-ink-muted">{p.items.length > 0 ? formatList(p.items.map((i) => `${i.quantity} × ${i.name}`), locale) : t("group.friend.nothing")}</p>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
