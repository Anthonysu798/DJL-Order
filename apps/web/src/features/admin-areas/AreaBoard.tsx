// Which provinces and cities are open (specs/09 §3.4). Open ones first; nothing here is decided in the browser.
"use client";
import type { Area, AreaCheck, AreaCity, AreaList } from "@maple/contracts";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { PageBody, Panel } from "@maple/ui";
import { useState } from "react";
import { AdminHeader, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { ChangeCheck } from "./ChangeCheck.tsx";
import { ChangeCity } from "./ChangeCity.tsx";
import { ChangeProvince } from "./ChangeProvince.tsx";
import { ProvinceRow } from "./ProvinceRow.tsx";

type Asking = { readonly province: Area["province"] } & ({ readonly kind: "province" } | { readonly kind: "city"; readonly city: AreaCity | null } | { readonly kind: "check"; readonly check: AreaCheck });

/** Provinces by state, and the restaurants in them, as the list on the page gives them. */
function useFigures(areas: readonly Area[]): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  const n = (count: number) => formatCount(count, locale);
  const open = areas.filter((a) => a.status === "OPEN");
  const listed = open.filter((a) => a.city_rule !== "ALL").length;
  return [
    { label: t("areas.figures.open"), value: n(open.length), ...(listed ? { note: t("areas.figures.listed", { quantity: listed }) } : {}) },
    { label: t("areas.figures.closed"), value: n(areas.length - open.length) },
    { label: t("areas.figures.stores"), value: n(open.reduce((sum, a) => sum + a.stores, 0)) },
  ];
}

export function AreaBoard({ initial }: { readonly initial: AreaList }) {
  const t = useT();
  const [list, setList] = useState(initial);
  const [asking, setAsking] = useState<Asking | null>(null);
  const area = asking ? list.areas.find((a) => a.province === asking.province) : undefined;
  const close = () => setAsking(null);
  const reload = () => { apiCall<AreaList>("GET", "/v1/admin/areas").then(setList, () => undefined); };
  const sheet = area ? { area, mayOpen: list.may_open, onClose: close, onChanged: setList, onStale: reload } : null;
  const figures = useFigures(list.areas);
  const ordered = [...list.areas].sort((a, b) => Number(b.status === "OPEN") - Number(a.status === "OPEN"));
  return (
    <>
      <AdminHeader title={t("areas.title")} />
      <PageBody>
        <p className="-mt-3 max-w-prose text-[15px] text-ink-muted">{t("areas.lead")} {list.may_open ? null : t("areas.closeOnly")}</p>
        <FigureStrip figures={figures} />
        <Panel title={t("areas.provinces")} bodyClassName="-my-4">
          <ul className="divide-y divide-line">
            {ordered.map((a) => (
              <ProvinceRow key={a.province} area={a} mayOpen={list.may_open} onProvince={() => setAsking({ kind: "province", province: a.province })}
                onCity={(city) => setAsking({ kind: "city", province: a.province, city })} onCheck={(check) => setAsking({ kind: "check", province: a.province, check })} />
            ))}
          </ul>
        </Panel>
      </PageBody>
      {sheet && asking?.kind === "province" ? <ChangeProvince {...sheet} /> : null}
      {sheet && asking?.kind === "city" ? <ChangeCity {...sheet} city={asking.city ? sheet.area.cities.find((c) => c.city_key === asking.city?.city_key) ?? asking.city : null} /> : null}
      {sheet && asking?.kind === "check" ? <ChangeCheck {...sheet} check={asking.check} /> : null}
    </>
  );
}
