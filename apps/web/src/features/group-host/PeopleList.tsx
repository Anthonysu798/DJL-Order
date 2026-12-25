// Who is in, who is done, and whose dish sold out (EC-248). Somebody can be taken out here.
"use client";
import type { HostedGroup } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useState } from "react";
import { KitDialog } from "../shop-kit/index.ts";
import { initialOf } from "./groupPerson.ts";
import type { HostedGroupFlow } from "./useHostedGroup.ts";

type Person = HostedGroup["people"][number];

export function PeopleList({ flow, group }: { readonly flow: HostedGroupFlow; readonly group: HostedGroup }) {
  const t = useT();
  const [leaving, setLeaving] = useState<Person | null>(null);
  return (
    <div>
      <h3 className="gh-ppl-h">{t("group.host.people")}{group.people.length > 0 ? <span className="bdg" aria-hidden="true">{group.people.length}</span> : null}</h3>
      {group.people.length === 0 ? <p className="gh-none">{t("group.host.nobody")}</p> : (
        <ul className="gh-ppl">
          {group.people.map((p) => (
            <li key={p.member_id} className="gh-p">
              <span className="gh-av" aria-hidden="true" data-i={initialOf(p.name)} />
              <div className="gh-p-tx">
                <b>{p.name}</b>
                <p className="gh-p-s">
                  <span><span className={p.done ? "dot" : "dot off"} aria-hidden="true" />{t(p.done ? "group.host.done" : "group.host.choosing")}</span>
                  <span>{t("group.host.dishes", { count: p.item_count })}</span>
                </p>
                {p.sold_out ? <p className="wb-tag r">{t("group.host.soldOut")}</p> : null}
              </div>
              <button type="button" className="btn wb-ghost press wb-sm" disabled={flow.busy} aria-label={t("group.host.removeName", { name: p.name })} onClick={() => { flow.clear(); setLeaving(p); }}>{t("group.host.remove")}</button>
            </li>
          ))}
        </ul>
      )}
      <KitDialog confirm open={leaving !== null} onOpenChange={(open) => { if (!open) setLeaving(null); }} title={t("group.host.removeTitle", { name: leaving?.name ?? "" })} description={t("group.host.removeBody")} closeLabel={t("group.host.close")} busy={flow.busy}
        footer={<>
          <button type="button" className="btn w press gh-fb" disabled={flow.busy} onClick={() => setLeaving(null)}>{t("group.host.keep")}</button>
          <button type="button" className="btn wb-danger press gh-fb" disabled={flow.busy} aria-busy={flow.busy} onClick={() => { if (leaving) void flow.remove(leaving.member_id).then(() => setLeaving(null)); }}>{flow.busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t("group.host.remove")}</button>
        </>} />
    </div>
  );
}
