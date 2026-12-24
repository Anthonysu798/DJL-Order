// Who is in, who is done, and whose dish sold out (EC-248). Somebody can be taken out here.
"use client";
import type { HostedGroup } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, ConfirmDialog, StatusDot } from "@maple/ui";
import { useState } from "react";
import type { HostedGroupFlow } from "./useHostedGroup.ts";

type Person = HostedGroup["people"][number];

export function PeopleList({ flow, group }: { readonly flow: HostedGroupFlow; readonly group: HostedGroup }) {
  const t = useT();
  const [leaving, setLeaving] = useState<Person | null>(null);
  return (
    <div>
      <h3 className="text-base font-bold text-ink">{t("group.host.people")}</h3>
      {group.people.length === 0 ? <p className="mt-1 text-[15px] text-ink-muted">{t("group.host.nobody")}</p> : (
        <ul className="mt-1 divide-y divide-line">
          {group.people.map((p) => (
            <li key={p.member_id} className="flex min-h-14 items-center justify-between gap-3 py-1.5">
              <div className="min-w-0">
                <p className="text-[15px] font-medium break-words text-ink">{p.name}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-subtle">
                  <span className="inline-flex items-center gap-1.5"><StatusDot tone={p.done ? "success" : "neutral"} />{t(p.done ? "group.host.done" : "group.host.choosing")}</span>
                  <span className="m-tnum">{t("group.host.dishes", { count: p.item_count })}</span>
                </p>
                {p.sold_out ? <p className="mt-1 m-fault">{t("group.host.soldOut")}</p> : null}
              </div>
              <Button variant="ghost" shape="key" className="min-h-11 shrink-0" disabled={flow.busy} aria-label={t("group.host.removeName", { name: p.name })} onClick={() => { flow.clear(); setLeaving(p); }}>{t("group.host.remove")}</Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={leaving !== null} onOpenChange={(open) => { if (!open) setLeaving(null); }} title={t("group.host.removeTitle", { name: leaving?.name ?? "" })} body={t("group.host.removeBody")}
        keepLabel={t("group.host.keep")} actionLabel={t("group.host.remove")} busy={flow.busy} onAction={() => { if (leaving) void flow.remove(leaving.member_id).then(() => setLeaving(null)); }} />
    </div>
  );
}
