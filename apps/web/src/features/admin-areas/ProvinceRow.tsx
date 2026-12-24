// One province: open or closed, and behind "Details" its checklist and its cities (specs/09 §3.4).
"use client";
import type { Area, AreaCheck, AreaCity } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Button, CheckCircleIcon, Icon, StatusChip } from "@maple/ui";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { choicesFor } from "./provinceChoice.ts";

export interface RowActions {
  readonly onProvince: () => void;
  readonly onCity: (city: AreaCity | null) => void;
  readonly onCheck: (check: AreaCheck) => void;
}

function useChanged() {
  const t = useT();
  const locale = useLocale();
  return (x: { changed_at: string | null; changed_by: string | null; reason: string | null }) =>
    (x.changed_at ? t("areas.changed", { time: formatScheduled(x.changed_at, locale, ADMIN_TIME_ZONE), who: x.changed_by ?? t("areas.nobody"), reason: x.reason ?? "" }) : null);
}

function Checklist({ area, mayOpen, onCheck }: { readonly area: Area; readonly mayOpen: boolean; readonly onCheck: RowActions["onCheck"] }) {
  const t = useT();
  const locale = useLocale();
  const open = area.status === "OPEN";
  return (
    <section aria-label={t("areas.checklist")}>
      <h4 className="text-sm font-medium text-ink">{t("areas.checklist")}</h4>
      <p className="text-sm text-ink-subtle">{open ? t("areas.closeFirst", { place: t(`areas.province.${area.province}`) }) : t("areas.checkNote")}</p>
      <ul className="mt-1 divide-y divide-line">
        {area.checklist.map((c) => (
          <li key={c.key} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="grid size-5 shrink-0 place-items-center">{c.done ? <Icon icon={CheckCircleIcon} size={20} className="text-success" /> : <span aria-hidden className="size-4 rounded-full border border-field" />}</span>
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-[15px] text-ink">{t(`areas.check.${c.key}`)}</span>
              {c.done && c.at ? <span className="block text-sm break-words text-ink-subtle">{t("areas.done", { who: c.by ?? t("areas.nobody"), time: formatScheduled(c.at, locale, ADMIN_TIME_ZONE) })}</span> : null}
              {c.key === "TAX" && area.provincial_tax_unconfirmed ? <span className="block text-sm text-warning">{t("areas.taxUnconfirmed")}</span> : null}
            </span>
            {mayOpen && !(open && c.done) ? (
              <Button size="sm" className="min-h-11 max-sm:ml-8" onClick={() => onCheck(c)} aria-label={`${t(c.done ? "areas.untick" : "areas.tick")}: ${t(`areas.check.${c.key}`)}`}>{t(c.done ? "areas.untick" : "areas.tick")}</Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cities({ area, mayOpen, onCity }: { readonly area: Area; readonly mayOpen: boolean; readonly onCity: RowActions["onCity"] }) {
  const t = useT();
  const changed = useChanged();
  return (
    <section aria-label={t("areas.cities")}>
      <h4 className="text-sm font-medium text-ink">{t("areas.cities")}</h4>
      {area.cities.length === 0 ? <p className="py-2 text-[15px] text-ink-muted">{t("areas.noCities")}</p> : (
        <ul className="mt-1 divide-y divide-line">
          {area.cities.map((c) => (
            <li key={c.city_key} className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 flex-1 basis-56">
                <span className="block text-[15px] break-words text-ink">{c.city}</span>
                <span className="m-tnum block text-sm break-words text-ink-subtle">
                  {t("areas.stores", { count: c.stores })} · {c.status === "OPEN" && !c.open ? t("areas.waits") : changed(c) ?? t("areas.follows")}
                </span>
              </span>
              <StatusChip tone={c.open ? "success" : "neutral"}>{t(c.open ? "areas.open" : "areas.closed")}</StatusChip>
              {mayOpen || c.status !== "CLOSED" ? <Button size="sm" className="min-h-11" onClick={() => onCity(c)} aria-label={`${t("areas.change")}: ${c.city}`}>{t("areas.change")}</Button> : null}
            </li>
          ))}
        </ul>
      )}
      <Button size="sm" className="mt-2 min-h-11" onClick={() => onCity(null)}>{t("areas.addCity")}</Button>
    </section>
  );
}

export function ProvinceRow({ area, mayOpen, onProvince, onCity, onCheck }: RowActions & { readonly area: Area; readonly mayOpen: boolean }) {
  const t = useT();
  const changed = useChanged();
  const name = t(`areas.province.${area.province}`);
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-[15px] font-medium text-ink">{name}</h3>
          <p className="m-tnum text-sm break-words text-ink-subtle">{[t("areas.stores", { count: area.stores }), changed(area)].filter(Boolean).join(" · ")}</p>
        </div>
        <StatusChip tone={area.status === "CLOSED" ? "neutral" : area.city_rule === "ALL" ? "success" : "warning"}>{t(area.status === "CLOSED" ? "areas.closed" : area.city_rule === "ALL" ? "areas.open" : "areas.listed")}</StatusChip>
        {choicesFor(area, mayOpen).length > 0 ? <Button size="sm" className="min-h-11" onClick={onProvince} aria-label={`${t("areas.change")}: ${name}`}>{t("areas.change")}</Button> : null}
      </div>
      <details className="mt-1">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink">{t("areas.details", { place: name })}</summary>
        <div className="grid gap-x-10 gap-y-6 pt-2 pb-2 lg:grid-cols-2">
          <Checklist area={area} mayOpen={mayOpen} onCheck={onCheck} />
          <Cities area={area} mayOpen={mayOpen} onCity={onCity} />
        </div>
      </details>
    </li>
  );
}
