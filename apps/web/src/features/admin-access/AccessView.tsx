// Staff sign-in (09 §1): your own passkeys and authenticator, and for ADMINs everybody's second step with the reset, and
// who is staff at all: giving a role, changing it, taking it away (§12).
"use client";
import type { AdminMe, PasskeyRow, StaffList, StaffRow } from "@maple/contracts";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { Button, PageBody, Panel } from "@maple/ui";
import { useState } from "react";
import { CodeForm, ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { PasskeyList } from "../passkeys/index.ts";
import { staffName } from "./roles.ts";
import { ChangeRole, GiveRole, RemoveRole } from "./RoleSheets.tsx";
import { StaffPanel, type StaffAsk } from "./StaffPanel.tsx";

const PATHS = { list: "/v1/admin/passkeys", options: "/v1/admin/mfa/passkeys/options", create: "/v1/admin/mfa/passkeys" } as const;

/** Who can sign in and how, counted from the list an admin gets. "Locked" is as of when the page was read. */
function useFigures(staff: readonly StaffRow[]): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  return [
    { label: t("access.figures.staff"), value: formatCount(staff.length, locale) },
    { label: t("access.figures.passkey"), value: formatCount(staff.filter((s) => s.passkeys > 0).length, locale) },
    { label: t("access.figures.bare"), value: formatCount(staff.filter((s) => s.passkeys === 0 && !s.totp).length, locale) },
    { label: t("access.figures.locked"), value: formatCount(staff.filter((s) => s.locked_until !== null).length, locale) },
  ];
}

interface Props { readonly me: AdminMe; readonly passkeys: readonly PasskeyRow[]; readonly staff: readonly StaffRow[] | null }

/** One sheet at a time: a role for someone new, or a change to one person on the list. */
type Open = { readonly what: "give" } | { readonly what: StaffAsk; readonly person: StaffRow };

export function AccessView({ me, passkeys, staff }: Props) {
  const t = useT();
  const [list, setList] = useState(staff);
  const [open, setOpen] = useState<Open | null>(null);
  const action = useAdminAction();
  const close = () => setOpen(null);
  const reset = async (reason: string) => {
    if (open?.what === "reset") setList((await apiCall<StaffList>("POST", `/v1/admin/staff/${open.person.user_id}/reset`, { reason })).staff);
  };
  const figures = useFigures(list ?? []);
  const refresh = () => { if (staff) void apiCall<StaffList>("GET", "/v1/admin/staff").then((r) => setList(r.staff), () => undefined); };
  // The API decides again on every call; the buttons are only left out for roles it would refuse anyway.
  const admin = me.role === "ADMIN" && list !== null;
  return (
    <>
      <AdminHeader title={t("access.title")} {...(admin ? { actions: <Button variant="primary" onClick={() => setOpen({ what: "give" })}>{t("access.give.button")}</Button> } : {})} />
      <PageBody>
        {list ? <FigureStrip figures={figures} /> : null}
        <Panel title={t("access.mine")} description={t(me.totp ? "access.mineBoth" : "access.minePasskeys")}>
          <PasskeyList first={passkeys} paths={PATHS} timeZone={ADMIN_TIME_ZONE} onChanged={refresh}
            confirm={(done) => <div className="flex flex-col gap-4"><p className="text-[15px] text-ink-muted">{t("admin.verify.stepUp")}</p><CodeForm onAccepted={done} /></div>} />
        </Panel>
        {list ? <StaffPanel staff={list} onAsk={(person, what) => setOpen({ what, person })} /> : null}
      </PageBody>
      {open?.what === "give" ? <GiveRole onClose={close} onChanged={setList} /> : null}
      {open?.what === "change" ? <ChangeRole person={open.person} onClose={close} onChanged={setList} onStale={refresh} /> : null}
      {open?.what === "remove" ? <RemoveRole person={open.person} onClose={close} onChanged={setList} onStale={refresh} /> : null}
      {open?.what === "reset" ? (
        <ConfirmSheet title={t("access.resetTitle", { name: staffName(open.person) })} effect={t("access.resetEffect")} confirm={t("access.resetConfirm")} danger ask="reason" max={500} done={t("access.didReset")} action={action}
          onClose={close} onConfirm={reset} />
      ) : null}
    </>
  );
}
