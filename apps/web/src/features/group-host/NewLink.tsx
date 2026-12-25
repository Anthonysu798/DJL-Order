// EC-249: the link went to somebody it wasn't meant for. A new one stops the old one, and the organizer says who stays.
// Somebody who joins while this is open is not on the list, so they don't stay.
"use client";
import type { HostedGroup } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useState } from "react";
import { KitDialog } from "../shop-kit/index.ts";
import type { HostedGroupFlow } from "./useHostedGroup.ts";

export function NewLink({ flow, group, onClose }: { readonly flow: HostedGroupFlow; readonly group: HostedGroup; readonly onClose: () => void }) {
  const t = useT();
  const [asked] = useState(group.people); // fixed while the question is open: nobody new is kept unseen
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string, stays: boolean) => setOut((prev) => { const next = new Set(prev); if (stays) next.delete(id); else next.add(id); return next; });
  const make = () => { void flow.newLink(asked.filter((p) => !out.has(p.member_id)).map((p) => p.member_id)).then(onClose); };
  return (
    <KitDialog confirm open onOpenChange={(open) => { if (!open) onClose(); }} title={t("group.host.resetTitle")} description={t("group.host.resetBody")} closeLabel={t("group.host.close")} busy={flow.busy}
      footer={<>
        <button type="button" className="btn w press gh-fb" disabled={flow.busy} onClick={onClose}>{t("group.host.resetNo")}</button>
        <button type="button" className="btn k d press gh-fb" disabled={flow.busy} aria-busy={flow.busy} onClick={make}>{flow.busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t("group.host.newLink")}</button>
      </>}>
      {asked.length > 0 ? (
        <fieldset className="gh-who">
          <legend>{t("group.host.resetWho")}</legend>
          {asked.map((p) => (
            <button key={p.member_id} type="button" className="ck" role="checkbox" aria-checked={!out.has(p.member_id)} onClick={() => toggle(p.member_id, out.has(p.member_id))}>
              <span className="bx"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" /></svg></span>
              <span><b>{p.name}</b><span className="m">{t("group.host.dishes", { count: p.item_count })}</span></span>
            </button>
          ))}
        </fieldset>
      ) : null}
    </KitDialog>
  );
}
