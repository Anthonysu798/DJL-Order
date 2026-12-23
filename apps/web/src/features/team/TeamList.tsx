// Members and pending invites. Emails arrive masked from the API; we never see or show full addresses.
"use client";
import type { PendingInvite, TeamResponse } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { Button, StatusChip } from "@maple/ui";

type Member = TeamResponse["members"][number];

function initials(m: { display_name?: string | null; email_masked: string }): string {
  const src = m.display_name?.trim() || m.email_masked;
  return src.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
}

interface Props {
  readonly team: TeamResponse;
  readonly meId: string;
  readonly timeZone: string;
  readonly canRemove: (m: Member) => boolean;
  readonly onRemove: (m: Member) => void;
  readonly onRevoke: (i: PendingInvite) => void;
  readonly canRevoke: boolean;
}

export function TeamList({ team, meId, timeZone, canRemove, onRemove, onRevoke, canRevoke }: Props) {
  const t = useT();
  const locale = useLocale();
  const day = (iso: string) => formatDay(new Date(iso), locale, timeZone);
  const scope = (ids: readonly string[] | null) => (ids === null ? t("team.allStores") : t("team.stores", { count: ids.length }));
  return (
    <ul className="divide-y divide-line">
      {team.members.map((m) => (
        <li key={m.user_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-wash text-sm font-semibold text-ink">{initials(m)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium text-ink">
              {m.display_name ?? m.email_masked}{m.user_id === meId ? <span className="font-normal text-ink-subtle"> · {t("team.you")}</span> : null}
            </p>
            <p className="text-sm text-pretty text-ink-subtle">
              {m.display_name ? `${m.email_masked} · ` : ""}{scope(m.store_ids)} · {m.last_active_at ? t("team.lastActive", { time: day(m.last_active_at) }) : t("team.neverActive")}
            </p>
          </div>
          <StatusChip tone={m.role === "OWNER" ? "accent" : "neutral"}>{t(`team.role.${m.role}`)}</StatusChip>
          {canRemove(m) ? <Button variant="ghost" flush="end" size="sm" onClick={() => onRemove(m)}>{t("team.remove.action")}</Button> : <span className="w-16" aria-hidden />}
        </li>
      ))}
      {team.invites.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-sm text-ink-subtle">{initials(i)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] text-ink">{i.email_masked}</p>
            <p className="text-sm text-pretty text-ink-subtle">{scope(i.store_ids)} · {t("team.pending", { time: day(i.expires_at) })}</p>
          </div>
          <StatusChip tone="info">{t(`team.role.${i.role}`)}</StatusChip>
          {canRevoke ? <Button variant="ghost" flush="end" size="sm" onClick={() => onRevoke(i)}>{t("team.remove.action")}</Button> : <span className="w-16" aria-hidden />}
        </li>
      ))}
    </ul>
  );
}
