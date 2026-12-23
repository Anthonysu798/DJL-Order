// Staff sign-in (09 §1): your own passkeys and authenticator, and for ADMINs everybody's second step with the reset.
"use client";
import type { AdminMe, PasskeyRow, StaffList, StaffRow } from "@maple/contracts";
import { formatClock, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, PageBody, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { CodeForm, ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { PasskeyList } from "../passkeys/index.ts";

const PATHS = { list: "/v1/admin/passkeys", options: "/v1/admin/mfa/passkeys/options", create: "/v1/admin/mfa/passkeys" } as const;

function Person({ s, onReset }: { readonly s: StaffRow; readonly onReset: () => void }) {
  const t = useT();
  const locale = useLocale();
  const at = (iso: string) => `${formatDay(iso, locale, ADMIN_TIME_ZONE)}, ${formatClock(iso, locale, ADMIN_TIME_ZONE)}`;
  const steps = [s.passkeys > 0 ? t("access.passkeys", { quantity: s.passkeys }) : null, s.totp ? t("access.authenticator") : null].filter(Boolean).join(" · ");
  const name = s.name ?? s.email_masked ?? s.user_id;
  return (
    <li className="grid items-center gap-x-5 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_17rem_6rem]">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium break-words text-ink">{name}{s.is_me ? <span className="font-normal text-ink-subtle"> · {t("access.you")}</span> : null}</span>
        <span className="block text-sm text-ink-subtle">{[t(`admin.role.${s.role}`), s.email_masked].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] text-ink">{steps || t("access.nothing")}</span>
        <span className="block text-sm text-ink-subtle">{s.last_seen_at ? t("access.seen", { when: at(s.last_seen_at) }) : t("access.never")}</span>
      </span>
      <span className="flex flex-wrap items-center gap-2 md:justify-end">
        {s.locked_until ? <StatusChip tone="danger">{t("access.locked", { when: formatClock(s.locked_until, locale, ADMIN_TIME_ZONE) })}</StatusChip> : null}
        {s.is_me ? null : <Button size="sm" variant="ghost" flush="end" disabled={!steps} aria-label={t("access.resetOne", { name })} onClick={onReset}>{t("access.reset")}</Button>}
      </span>
    </li>
  );
}

interface Props { readonly me: AdminMe; readonly passkeys: readonly PasskeyRow[]; readonly staff: readonly StaffRow[] | null; readonly theme: "light" | "dark" | "system" }

export function AccessView({ me, passkeys, staff, theme }: Props) {
  const t = useT();
  const [list, setList] = useState(staff);
  const [asking, setAsking] = useState<StaffRow | null>(null);
  const action = useAdminAction();
  const reset = async (reason: string) => {
    if (asking) setList((await apiCall<StaffList>("POST", `/v1/admin/staff/${asking.user_id}/reset`, { reason })).staff);
  };
  const refresh = () => { if (staff) void apiCall<StaffList>("GET", "/v1/admin/staff").then((r) => setList(r.staff), () => undefined); };
  return (
    <>
      <AdminHeader title={t("access.title")} theme={theme} />
      <PageBody>
        <Panel title={t("access.mine")} description={t(me.totp ? "access.mineBoth" : "access.minePasskeys")}>
          <PasskeyList first={passkeys} paths={PATHS} timeZone={ADMIN_TIME_ZONE} onChanged={refresh}
            confirm={(done) => <div className="flex flex-col gap-4"><p className="text-[15px] text-ink-muted">{t("admin.verify.stepUp")}</p><CodeForm onAccepted={done} /></div>} />
        </Panel>
        {list ? (
          <Panel title={t("access.staff")} description={t("access.staffHint")} bodyClassName="px-0 pb-0">
            <ul className="divide-y divide-line border-t border-line">{list.map((s) => <Person key={s.user_id} s={s} onReset={() => setAsking(s)} />)}</ul>
          </Panel>
        ) : null}
      </PageBody>
      {asking ? (
        <ConfirmSheet title={t("access.resetTitle", { name: asking.name ?? asking.email_masked ?? "" })} effect={t("access.resetEffect")} confirm={t("access.resetConfirm")} danger ask="reason" max={500} action={action}
          onClose={() => setAsking(null)} onConfirm={reset} />
      ) : null}
    </>
  );
}
