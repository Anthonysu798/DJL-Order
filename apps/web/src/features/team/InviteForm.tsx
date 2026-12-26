// Invite by email with a role picker that explains each role (08 §2). MANAGERs may only invite STAFF.
"use client";
import type { InviteResponse, MeResponse } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, cx, Field } from "@maple/ui";
import { useState, type FormEvent } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { needsSignIn } from "../sign-in-again/index.ts";

type Role = "OWNER" | "MANAGER" | "STAFF";
const ROLES: readonly Role[] = ["STAFF", "MANAGER", "OWNER"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface Props {
  readonly storeId: string;
  readonly myRole: MeResponse["stores"][number]["role"];
  /** Bringing in an owner or manager needs a sign-in of the last ten minutes. */
  readonly onSignIn: () => void;
  readonly onInvited: (r: InviteResponse, email: string) => void;
}

export function InviteForm({ storeId, myRole, onSignIn, onInvited }: Props) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("STAFF");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = (r: Role) => myRole === "OWNER" || r === "STAFF";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!EMAIL.test(email.trim())) return setError(t("team.errors.invalidEmail"));
    setError(null);
    setBusy(true);
    try {
      const r = await apiCall<InviteResponse>("POST", `/v1/merchant/stores/${storeId}/members`, { email: email.trim(), role, store_ids: role === "OWNER" ? null : [storeId] });
      onInvited(r, r.invite.email_masked);
      setEmail("");
    } catch (err) {
      if (needsSignIn(err)) return onSignIn();
      const code = err instanceof ApiFailure ? err.code : "INTERNAL";
      setError(code === "ROLE_NOT_ALLOWED" ? t("team.errors.roleNotAllowed") : code === "CONFLICT" ? t("team.errors.alreadyMember") : t("shell.errors.actionFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
      <Field label={t("team.invite.email")} type="email" autoComplete="off" value={email} error={error} onChange={(e) => setEmail(e.target.value)} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">{t("team.invite.role")}</legend>
        {ROLES.map((r) => (
          <label key={r} className={cx("flex cursor-pointer items-start gap-3 rounded-sm border px-3 py-2.5", role === r ? "border-ink bg-accent-wash" : "border-line hover:border-line-strong",
            !allowed(r) && "cursor-not-allowed opacity-50")}>
            <input type="radio" name="role" value={r} checked={role === r} disabled={!allowed(r)} onChange={() => setRole(r)} className="mt-1 size-4 accent-[var(--m-accent)]" />
            <span><span className="block text-[15px] font-medium text-ink">{t(`team.role.${r}`)}</span><span className="block text-sm text-ink-subtle">{t(`team.roleHint.${r}`)}</span></span>
          </label>
        ))}
        {myRole !== "OWNER" ? <p className="text-sm text-ink-subtle">{t("team.invite.ownerOnly")}</p> : null}
      </fieldset>
      <p className="text-sm text-ink-subtle">{t("team.invite.hint")}</p>
      <Button type="submit" variant="primary" busy={busy} disabled={!email.trim()}>{t("team.invite.send")}</Button>
    </form>
  );
}
