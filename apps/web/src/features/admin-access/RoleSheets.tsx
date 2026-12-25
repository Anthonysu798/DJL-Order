// Who is staff (09 §1, §12): an ADMIN gives a role, changes it or takes it away. Each asks for a reason and, when the
// last second step is older than five minutes, for a new one; the list on the page is the one the API answers with.
"use client";
import type { StaffRow } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Field } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ApiFailure } from "../api/index.ts";
import { RolePicker } from "./RolePicker.tsx";
import { GIVE_WORDS, ROW_WORDS, staffName, type StaffRole } from "./roles.ts";
import { useStaffChange } from "./useStaffChange.ts";

interface SheetProps { readonly onClose: () => void; readonly onChanged: (staff: readonly StaffRow[]) => void }
interface RowProps extends SheetProps { readonly person: StaffRow; readonly onStale: () => void }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** "Not found" for a person on the list means the list is old (another admin was quicker): it is read again. */
async function orReload<T>(work: Promise<T>, reload: () => void): Promise<T> {
  try {
    return await work;
  } catch (e) {
    if (e instanceof ApiFailure && e.code === "NOT_FOUND") reload();
    throw e;
  }
}

/** The address travels in the body only: never in the path, a message on screen or the green "done" line. */
export function GiveRole({ onClose, onChanged }: SheetProps) {
  const t = useT();
  const action = useAdminAction(undefined, GIVE_WORDS);
  const send = useStaffChange();
  const [email, setEmail] = useState("");
  const [left, setLeft] = useState(false);
  const [role, setRole] = useState<StaffRole | null>(null);
  const ok = EMAIL.test(email.trim());
  return (
    <ConfirmSheet title={t("access.give.title")} effect={t("access.give.effect")} confirm={t("access.give.confirm")} ask="reason" max={500} ready={ok && role !== null} done={t("access.did.give")} action={action} onClose={onClose}
      onConfirm={async (reason) => { if (role) onChanged(await send("POST", "/v1/admin/staff", { email: email.trim(), role, reason })); }}>
      <Field type="email" autoComplete="off" spellCheck={false} label={t("access.give.email")} hint={t("access.give.emailHint")} error={left && !ok ? t("access.give.emailWrong") : null} maxLength={254}
        value={email} onBlur={() => setLeft(true)} onChange={(e) => setEmail(e.target.value)} />
      <RolePicker value={role} onChange={setRole} />
    </ConfirmSheet>
  );
}

/** Opens on the role the person has; the button wakes once another one is chosen. */
export function ChangeRole({ person, onClose, onChanged, onStale }: RowProps) {
  const t = useT();
  const action = useAdminAction(onStale, ROW_WORDS);
  const send = useStaffChange();
  const [role, setRole] = useState<StaffRole>(person.role);
  return (
    <ConfirmSheet title={t("access.change.title", { name: staffName(person) })} effect={t("access.change.effect")} confirm={t("access.change.confirm")} ask="reason" max={500} ready={role !== person.role} done={t("access.did.change")}
      action={action} onClose={onClose} onConfirm={async (reason) => onChanged(await orReload(send("PUT", `/v1/admin/staff/${person.user_id}/role`, { role, reason }), onStale))}>
      <RolePicker value={role} current={person.role} onChange={setRole} />
    </ConfirmSheet>
  );
}

export function RemoveRole({ person, onClose, onChanged, onStale }: RowProps) {
  const t = useT();
  const action = useAdminAction(onStale, ROW_WORDS);
  const send = useStaffChange();
  return (
    <ConfirmSheet title={t("access.remove.title", { name: staffName(person) })} effect={t("access.remove.effect")} confirm={t("access.remove.confirm")} danger ask="reason" max={500} done={t("access.did.remove")}
      action={action} onClose={onClose} onConfirm={async (reason) => onChanged(await orReload(send("POST", `/v1/admin/staff/${person.user_id}/revoke`, { reason }), onStale))} />
  );
}
