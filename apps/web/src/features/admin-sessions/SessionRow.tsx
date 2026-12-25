// One open session: the browser and machine in words, where it was opened from, when it started, was last used and
// ends, and the button that ends it (09 §1, SEC-013). The browser's own name is untrusted: it is shown as text only,
// small and cut short, never as the label.
"use client";
import type { StaffSession } from "@maple/contracts";
import { formatClock, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, StatusChip } from "@maple/ui";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { describeDevice } from "./device.ts";

/** "Chrome on macOS"; the browser alone when the machine has no word here; "Not recorded" when the sign-in kept no name. */
export function useDeviceName(): (userAgent: string | null) => string {
  const t = useT();
  return (userAgent) => {
    const d = describeDevice(userAgent);
    if (d.browser === null || d.os === null) return t("staffConsole.sessions.noDevice");
    const browser = t(`staffConsole.sessions.browser.${d.browser}`);
    return d.os === "other" ? browser : t("staffConsole.sessions.device", { browser, os: t(`staffConsole.sessions.os.${d.os}`) });
  };
}

interface Props {
  readonly s: StaffSession;
  /** This row's own request is on its way. */
  readonly busy: boolean;
  /** Another change is on its way: one at a time. */
  readonly locked: boolean;
  /** Why ending this one did not work, said where the person pressed. */
  readonly fault: string | null;
  readonly onEnd: () => void;
}

export function SessionRow({ s, busy, locked, fault, onEnd }: Props) {
  const t = useT();
  const locale = useLocale();
  const device = useDeviceName()(s.user_agent);
  const day = (iso: string) => formatDay(iso, locale, ADMIN_TIME_ZONE);
  const at = (iso: string) => `${day(iso)}, ${formatClock(iso, locale, ADMIN_TIME_ZONE)}`;
  return (
    <li className="grid items-center gap-x-6 gap-y-3 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,19rem)_auto]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-[15px] font-medium break-words text-ink">{device}</span>
          {s.current ? <StatusChip tone="success">{t("staffConsole.sessions.current")}</StatusChip> : null}
          {s.kind === "ADMIN" ? null : <StatusChip>{t(`staffConsole.sessions.kind.${s.kind}`)}</StatusChip>}
        </div>
        {s.ip ? <span className="m-code mt-1 block break-all text-ink-muted">{s.ip}</span> : <span className="mt-1 block text-sm text-ink-subtle">{t("staffConsole.sessions.noAddress")}</span>}
        {s.user_agent ? <span title={s.user_agent} className="mt-0.5 block truncate text-xs text-ink-subtle">{s.user_agent}</span> : null}
      </div>
      <div className="m-tnum min-w-0 text-sm text-ink-subtle">
        <span className="block">{t("staffConsole.sessions.signedIn", { when: at(s.created_at) })}</span>
        <span className="block">{t("staffConsole.sessions.active", { when: at(s.last_seen_at) })}</span>
        <span className="block">{t("staffConsole.sessions.ends", { when: at(s.expires_at) })}</span>
      </div>
      <div className="flex md:justify-end">
        {s.current
          ? <Button size="sm" busy={busy} disabled={locked} onClick={onEnd}>{t("staffConsole.sessions.signOutHere")}</Button>
          : <Button size="sm" busy={busy} disabled={locked} aria-label={t("staffConsole.sessions.signOutOne", { device, date: day(s.created_at) })} onClick={onEnd}>{t("staffConsole.sessions.signOut")}</Button>}
      </div>
      {fault ? <p role="alert" className="text-sm font-medium text-danger md:col-span-3">{fault}</p> : null}
    </li>
  );
}
