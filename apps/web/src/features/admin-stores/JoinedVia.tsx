// "Joined directly" or "Came through a partner" (06 §5.1): it decides who is first of two equally good restaurants, so it
// takes a reason and a fresh code. OPS and ADMIN only.
"use client";
import type { AdminStoreAction, AdminStoreDetail } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { useAdminRole } from "../admin-shell/index.ts";

export function JoinedVia({ store, send, onStale }: { readonly store: AdminStoreDetail; readonly send: (a: AdminStoreAction) => Promise<void>; readonly onStale: () => void }) {
  const t = useT();
  const role = useAdminRole();
  const action = useAdminAction(onStale);
  const [open, setOpen] = useState(false);
  const other = store.joined_via === "DIRECT" ? "PARTNER" : "DIRECT";
  return (
    <Panel title={t("tools.store.joined.title")} description={t("tools.store.joined.hint")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-ink">{t(`tools.store.joined.${store.joined_via}`)}</p>
        {role === "OPS" || role === "ADMIN" ? <Button size="sm" onClick={() => setOpen(true)}>{t("tools.store.joined.change")}</Button> : null}
      </div>
      {open ? (
        <ConfirmSheet title={t("tools.store.joined.confirm", { store: store.name })} effect={t(`tools.store.joined.effect.${other}`)} confirm={t(`tools.store.joined.${other}`)}
          ask="reason" max={500} done={t("tools.store.joined.done")} action={action} onClose={() => setOpen(false)}
          onConfirm={(reason) => send({ action: "set_joined", expected_version: store.version, via: other, reason })} />
      ) : null}
    </Panel>
  );
}
