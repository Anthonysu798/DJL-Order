// "Sign out everywhere else": says what it ends and asks once. No written reason: it is the person's own sessions, and
// the API notes it in the sign-in trail by itself (09 §1, SEC-013). The session in use stays.
"use client";
import type { StaffSessionsRevoked } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Sheet, SheetFault } from "@maple/ui";
import { sayDone, useAdminAction } from "../admin-actions/index.ts";
import { apiCall } from "../api/index.ts";

interface Props {
  /** The other sessions on the page when the person asked. */
  readonly count: number;
  readonly onClose: () => void;
  /** They are ended: the list on the page should lose them. */
  readonly onDone: () => void;
}

export function SignOutOthers({ count, onClose, onDone }: Props) {
  const t = useT();
  const action = useAdminAction();
  const close = () => { action.clear(); onClose(); };
  const send = async () => {
    let revoked = 0;
    const ok = await action.run(async () => { revoked = (await apiCall<StaffSessionsRevoked>("POST", "/v1/admin/sessions/revoke-others")).revoked; });
    if (!ok) return;
    sayDone(t("staffConsole.sessions.didOthers", { count: revoked }));
    onDone();
  };
  return (
    <Sheet busy={action.busy} open side="center" onOpenChange={(o) => !o && close()} title={t("staffConsole.sessions.signOutOthers")} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={action.busy} onClick={close}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" busy={action.busy} onClick={() => void send()}>{t("staffConsole.sessions.signOutOthers")}</Button>
      </>}>
      <div className="flex flex-col gap-4">
        {action.error ? <SheetFault>{action.error}</SheetFault> : null}
        <p className="text-[15px] text-ink-muted">{t("staffConsole.sessions.othersEffect", { count })}</p>
      </div>
    </Sheet>
  );
}
