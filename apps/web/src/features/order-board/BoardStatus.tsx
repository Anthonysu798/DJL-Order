// Board-level status: today's completed/missed figures, the sound switch, and the banners that explain the
// connection, the sound prompt and the last action's outcome (specs/08 §4.2, §4.7, §11).
"use client";
import type { BoardResponse } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { Banner, Button, Count, Icon, SoundOffIcon, SoundOnIcon } from "@maple/ui";
import type { Connection } from "./useBoardFeed.ts";
import type { BoardNotice } from "./useBoardActions.ts";

export function BoardSummary({ data }: { readonly data: BoardResponse | null }) {
  const t = useT();
  const locale = useLocale();
  if (!data) return null;
  const missed = data.missed_today;
  return (
    <dl className="m-tnum flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
      <div className="flex items-baseline gap-2">
        <dt className="text-ink-subtle">{t("board.summary.completed")}</dt>
        <dd className="font-medium text-ink">
          {t("board.summary.completedValue", { count: data.completed_today.count, total: formatCents(data.completed_today.total_cents, locale) })}
        </dd>
      </div>
      <div className="flex items-center gap-2">
        <dt className="text-ink-subtle">{t("board.summary.missed")}</dt>
        <dd className="flex items-center gap-1.5 font-medium text-ink">
          {missed > 0 ? <Count tone="danger" value={missed} /> : null}
          {missed > 0 ? <span className="sr-only">{missed}</span> : t("board.summary.missedNone")}
        </dd>
      </div>
    </dl>
  );
}

export function SoundToggle({ muted, onToggle }: { readonly muted: boolean; readonly onToggle: () => void }) {
  const t = useT();
  return (
    <button type="button" aria-pressed={!muted} onClick={onToggle} title={t("board.sound.toggle")}
      className="inline-flex min-h-11 items-center gap-2 rounded-sm px-3 text-[15px] text-ink transition-colors first:-ml-3 hover:bg-sunken sm:first:ml-0">
      <Icon icon={muted ? SoundOffIcon : SoundOnIcon} className={muted ? "text-ink-subtle" : "text-ink"} />
      <span className="sr-only">{t("board.sound.toggle")}: </span>
      <span className={muted ? "text-ink-subtle line-through" : undefined}>{t(muted ? "board.sound.off" : "board.sound.on")}</span>
    </button>
  );
}

/** 08 §4.4: one tap arms the sound and keeps this screen awake until the shift ends. */
export function ShiftBanner({ on, onStart }: { readonly on: boolean; readonly onStart: () => void }) {
  const t = useT();
  if (on) return null;
  return <Banner tone="info" action={<Button size="sm" onClick={onStart}>{t("board.shift.start")}</Button>}>{t("board.shift.prompt")}</Banner>;
}

export interface BoardBannersProps {
  readonly connection: Connection;
  readonly online: boolean;
  readonly updatedAtMs: number | null;
  readonly timeZone: string;
  readonly soundPrompt: boolean;
  readonly onEnableSound: () => void;
  readonly notice: BoardNotice | null;
  readonly onDismiss: () => void;
}

export function BoardBanners({ connection, online, updatedAtMs, timeZone, soundPrompt, onEnableSound, notice, onDismiss }: BoardBannersProps) {
  const t = useT();
  const locale = useLocale();
  const updated = updatedAtMs ? t("board.connection.updated", { time: formatClock(new Date(updatedAtMs), locale, timeZone) }) : null;
  return (
    <>
      {/* The shell already says when the browser itself is offline; this banner covers "online but no live orders". */}
      {connection === "offline" && online ? <Banner tone="offline">{t("board.connection.offline")}{updated ? ` ${updated}` : ""}</Banner> : null}
      {connection === "reconnecting" ? <Banner tone="info">{t("board.connection.reconnecting")}</Banner> : null}
      {notice ? (
        <Banner tone={notice.tone} action={<Button variant="ghost" size="sm" onClick={onDismiss}>{t("board.notices.dismiss")}</Button>}>{notice.text}</Banner>
      ) : null}
      {soundPrompt ? <Banner tone="warning" action={<Button size="sm" onClick={onEnableSound}>{t("board.sound.enable")}</Button>}>{t("board.sound.prompt")}</Banner> : null}
    </>
  );
}
