// Four numbers in one strip: how much is going on right now, and under each the part of it that is going wrong.
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { FigureStrip } from "../admin-shell/index.ts";

interface Row { readonly label: string; readonly value: number; readonly note: string; readonly bad: boolean }

export function Figures({ live }: { readonly live: LiveNumbers }) {
  const t = useT();
  const locale = useLocale();
  const s = live.stages;
  const under = s.PLACED + s.ACCEPTED + s.PREPARING + s.READY + s.OUT_FOR_DELIVERY;
  const late = live.stores.reduce((n, x) => n + x.late, 0);
  const open = live.exceptions.reduce((n, x) => n + x.open, 0);
  const overdue = live.exceptions.reduce((n, x) => n + x.overdue, 0);
  const busy = live.stores.filter((x) => x.in_flight > 0).length;
  const figures: Row[] = [
    { label: t("staffConsole.overview.figures.under"), value: under, note: late ? t("staffConsole.overview.figures.late", { quantity: late }) : t("staffConsole.overview.figures.stores", { quantity: busy }), bad: late > 0 },
    { label: t("staffConsole.overview.figures.waiting"), value: s.PLACED, note: t("staffConsole.overview.figures.waitingNote"), bad: false },
    { label: t("staffConsole.overview.figures.deliveries"), value: live.deliveries.open,
      note: live.deliveries.no_courier ? t("staffConsole.overview.figures.noCourier", { quantity: live.deliveries.no_courier }) : live.deliveries.late ? t("staffConsole.overview.figures.late", { quantity: live.deliveries.late }) : t("staffConsole.overview.figures.onTime"),
      bad: live.deliveries.no_courier + live.deliveries.late > 0 },
    { label: t("staffConsole.overview.figures.problems"), value: open, note: overdue ? t("tools.live.overdue", { quantity: overdue }) : t("staffConsole.overview.figures.inTime"), bad: overdue > 0 },
  ];
  return <FigureStrip figures={figures.map((f) => ({ ...f, value: formatCount(f.value, locale) }))} />;
}
