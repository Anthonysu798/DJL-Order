// The shared list: who is in, who is done and what they are having. Names and amounts only, no notes.
"use client";
import type { JoinedGroup } from "@maple/contracts";
import { formatList, useLocale, useT } from "@maple/i18n";
import { Icon, UserGroupIcon } from "@maple/ui";
import { useId } from "react";
import { initialOf } from "../group-host/index.ts";

export function EveryoneList({ group }: { readonly group: JoinedGroup }) {
  const t = useT();
  const locale = useLocale();
  const titleId = useId();
  const open = group.stage === "OPEN";
  return (
    <section className="go-card" aria-labelledby={titleId}>
      <div className="go-card-h"><Icon icon={UserGroupIcon} className="i" /><h2 id={titleId}>{t("group.friend.everyone")}</h2><span className="m">{t("groupOrder.people", { count: group.everyone.length })}</span></div>
      <ul className="go-ppl">
        {group.everyone.map((p) => {
          const about = p.you ? t("group.friend.you") : p.organizer ? t("group.friend.organizer") : null;
          return (
            <li key={`${p.organizer ? "o" : "f"}${p.name}`} className="go-p">
              {/* the letter is drawn by the stylesheet, so the name is read once */}
              <span className={p.you ? "go-av me" : "go-av"} aria-hidden="true" data-i={initialOf(p.name)} />
              <div className="go-p-tx">
                <p className="go-p-n">
                  <span className="go-p-name">{p.name}{about ? <span className="go-p-role"> · {about}</span> : null}</span>
                  {open && !p.organizer ? <span className="go-p-st"><span className={p.done ? "dot" : "dot off"} aria-hidden="true" />{t(p.done ? "group.friend.done" : "group.friend.choosing")}</span> : null}
                </p>
                <p className="go-p-items">{p.items.length > 0 ? formatList(p.items.map((i) => `${i.quantity} × ${i.name}`), locale) : t("group.friend.nothing")}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
