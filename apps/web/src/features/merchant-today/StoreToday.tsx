// Live store facts for today (real API data): opening hours, what's sold out, and unpublished menu changes, one under
// the other in the column beside the day's numbers.
"use client";
import type { StoreView } from "@maple/contracts";
import { formatList, useLocale, useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { isOvernight, windowsFor } from "../hours-editor/index.ts";

interface Props {
  readonly view: StoreView;
  readonly todayLocal: string;
  readonly weekday: number;
  /** null when it could not be read just now; never shown as "none". */
  readonly soldOutCount: number | null;
  /** null when the viewer can't see the draft (STAFF) or it could not be read just now. */
  readonly draftChanges: number | null;
  readonly className?: string;
}

function Tile({ label, value, href, cta }: { readonly label: string; readonly value: ReactNode; readonly href?: string; readonly cta?: string }) {
  return (
    <div className="min-w-0 py-2">
      <div className="flex min-h-11 items-center justify-between gap-1">
        <p className="text-sm text-pretty text-ink-subtle">{label}</p>
        {href && cta ? <Link href={href} className="inline-flex min-h-11 shrink-0 items-center rounded-sm text-sm text-accent underline-offset-4 hover:underline">{cta}</Link> : null}
      </div>
      <p className="m-tnum -mt-1 text-[15px] leading-snug font-medium text-pretty text-ink">{value}</p>
    </div>
  );
}

export function StoreToday({ view, todayLocal, weekday, soldOutCount, draftChanges, className }: Props) {
  const t = useT();
  const locale = useLocale();
  const special = view.overrides.find((o) => o.date === todayLocal);
  const windows = windowsFor(view.hours, weekday);
  const range = (o: string, c: string) => `${o}–${c}${isOvernight({ opens_at: o, closes_at: c }) ? ` ${t("hours.nextDayNote")}` : ""}`;
  const hoursText = special
    ? (special.closed || !special.opens_at || !special.closes_at ? t("today.store.closedToday") : `${range(special.opens_at, special.closes_at)} · ${t("today.store.special")}`)
    : windows.length === 0 ? t("today.store.closedToday") : formatList(windows.map((w) => range(w.opens_at, w.closes_at)), locale);
  return (
    <section aria-label={view.name} className={cn("m-card m-reveal divide-y divide-line px-5 py-2 sm:px-6", className)}>
      <Tile label={t("today.store.hours")} value={hoursText} href="/m/hours" cta={t("today.store.manage")} />
      <Tile label={t("today.store.soldOut")} value={soldOutCount === null ? "–" : soldOutCount === 0 ? t("today.store.soldOutNone") : t("today.store.soldOutCount", { count: soldOutCount })}
        href="/m/menu" cta={t("today.store.manage")} />
      {draftChanges !== null ? (
        <Tile label={t("today.store.draft")} value={draftChanges === 0 ? t("today.store.draftNone") : t("today.store.draftCount", { count: draftChanges })}
          href="/m/menu" cta={t("today.store.manage")} />
      ) : null}
    </section>
  );
}
