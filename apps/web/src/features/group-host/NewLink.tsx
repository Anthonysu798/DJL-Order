// EC-249: the link went to somebody it wasn't meant for. A new one stops the old one, and the organizer says who stays.
// Somebody who joins while this is open is not on the list, so they don't stay.
"use client";
import type { HostedGroup } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { CheckRow, ConfirmDialog } from "@maple/ui";
import { useState } from "react";
import type { HostedGroupFlow } from "./useHostedGroup.ts";

export function NewLink({ flow, group, onClose }: { readonly flow: HostedGroupFlow; readonly group: HostedGroup; readonly onClose: () => void }) {
  const t = useT();
  const [asked] = useState(group.people); // fixed while the question is open: nobody new is kept unseen
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string, stays: boolean) => setOut((prev) => { const next = new Set(prev); if (stays) next.delete(id); else next.add(id); return next; });
  return (
    <ConfirmDialog open onOpenChange={(open) => { if (!open) onClose(); }} title={t("group.host.resetTitle")} body={t("group.host.resetBody")} keepLabel={t("group.host.resetNo")} actionLabel={t("group.host.newLink")}
      busy={flow.busy} onAction={() => { void flow.newLink(asked.filter((p) => !out.has(p.member_id)).map((p) => p.member_id)).then(onClose); }}>
      {asked.length > 0 ? (
        <fieldset>
          <legend className="text-sm font-medium text-ink">{t("group.host.resetWho")}</legend>
          {asked.map((p) => <CheckRow key={p.member_id} label={p.name} hint={t("group.host.dishes", { count: p.item_count })} checked={!out.has(p.member_id)} onChange={(on) => toggle(p.member_id, on)} />)}
        </fieldset>
      ) : null}
    </ConfirmDialog>
  );
}
