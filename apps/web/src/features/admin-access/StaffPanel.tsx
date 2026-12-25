// Everyone with a staff role, as an ADMIN sees them (09 §1): how each signs in, when they were last here, and what can be
// done to them. Your own row has no buttons: nobody changes their own role or resets their own sign-in.
"use client";
import type { StaffRow } from "@maple/contracts";
import { formatClock, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Panel, StatusChip } from "@maple/ui";
import { ListFoot, ListSearch, useListSearch } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";

export type StaffAsk = "change" | "remove" | "reset";
type Ask = (s: StaffRow, what: StaffAsk) => void;

function Person({ s, onAsk }: { readonly s: StaffRow; readonly onAsk: (what: StaffAsk) => void }) {
  const t = useT();
  const locale = useLocale();
  const at = (iso: string) => `${formatDay(iso, locale, ADMIN_TIME_ZONE)}, ${formatClock(iso, locale, ADMIN_TIME_ZONE)}`;
  const steps = [s.passkeys > 0 ? t("access.passkeys", { quantity: s.passkeys }) : null, s.totp ? t("access.authenticator") : null].filter(Boolean).join(" · ");
  const name = s.name ?? s.email_masked ?? s.user_id;
  return (
    <li className="grid items-center gap-x-5 gap-y-2 py-3.5 md:grid-cols-[minmax(0,1fr)_15rem] xl:grid-cols-[minmax(0,1fr)_15rem_22rem]">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium break-words text-ink">{name}{s.is_me ? <span className="font-normal text-ink-subtle"> · {t("access.you")}</span> : null}</span>
        <span className="block text-sm text-ink-subtle">{[t(`admin.role.${s.role}`), s.email_masked].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] text-ink">{steps || t("access.nothing")}</span>
        <span className="m-tnum block text-sm text-ink-subtle">{s.last_seen_at ? t("access.seen", { when: at(s.last_seen_at) }) : t("access.never")}</span>
      </span>
      <span className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-1 xl:justify-end">
        {s.locked_until ? <StatusChip tone="danger">{t("access.locked", { when: formatClock(s.locked_until, locale, ADMIN_TIME_ZONE) })}</StatusChip> : null}
        {s.is_me ? <span className="text-sm text-ink-subtle">{t("access.ownRole")}</span> : (
          <>
            <Button size="sm" aria-label={t("access.change.one", { name })} onClick={() => onAsk("change")}>{t("access.change.button")}</Button>
            <Button size="sm" disabled={!steps} aria-label={t("access.resetOne", { name })} onClick={() => onAsk("reset")}>{t("access.reset")}</Button>
            <Button size="sm" variant="danger" aria-label={t("access.remove.one", { name })} onClick={() => onAsk("remove")}>{t("access.remove.button")}</Button>
          </>
        )}
      </span>
    </li>
  );
}

export function StaffPanel({ staff, onAsk }: { readonly staff: readonly StaffRow[]; readonly onAsk: Ask }) {
  const t = useT();
  const search = useListSearch(staff, (s) => [s.name, s.email_masked, t(`admin.role.${s.role}`)]);
  return (
    <Panel title={t("access.staff")} description={t("access.staffHint")} actions={<ListSearch label={t("access.search")} value={search.query} onChange={search.setQuery} />}>
      <ListFoot search={search}><ul className="-mt-2 divide-y divide-line">{search.shown.map((s) => <Person key={s.user_id} s={s} onAsk={(what) => onAsk(s, what)} />)}</ul></ListFoot>
    </Panel>
  );
}
