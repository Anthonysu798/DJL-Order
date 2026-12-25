// One city's own switch (specs/09 §3.4). Typing a part of a city ("Scarborough") changes the whole city, and says so.
"use client";
import type { AreaCity, AreaList, PlaceStatus } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Field, Notice, RadioRows } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { apiCall } from "../api/index.ts";
import { ImpactLine } from "./ImpactLine.tsx";
import type { SheetProps } from "./sheetProps.ts";
import { useAreaImpact } from "./useAreaImpact.ts";

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;

export function ChangeCity({ area, city, mayOpen, onClose, onChanged, onStale }: SheetProps & { readonly city: AreaCity | null }) {
  const t = useT();
  const action = useAdminAction(onStale);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<PlaceStatus>(mayOpen && city?.open === false ? "OPEN" : "CLOSED");
  const typed = city?.city ?? name.trim();
  const ask = typed.length >= 2 ? { province: area.province, city: typed, status } : null;
  const { impact, retry } = useAreaImpact(ask);
  const known = typeof impact === "object" ? impact : null;
  const closing = status === "CLOSED";
  return (
    <ConfirmSheet title={city ? city.city : t("areas.cityTitle", { place: t(`areas.province.${area.province}`) })} effect={t("areas.lead")} confirm={t(closing ? "areas.confirmClose" : "areas.confirmOpen")} danger={closing}
      ask="reason" max={500} ready={known !== null} done={t(closing ? "areas.didClose" : "areas.didOpen")} action={action} onClose={onClose}
      onConfirm={async (reason) => onChanged(await apiCall<AreaList>("PUT", `/v1/admin/areas/${area.province}/cities`, { city: typed, status, reason, expected_version: city?.version ?? known?.city_version ?? 0 }))}>
      {city ? null : <Field label={t("areas.city")} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} hint={ask ? undefined : t("areas.cityShort")} />}
      {mayOpen ? <RadioRows label={t("areas.newState")} value={status} onChange={setStatus} rows={(["OPEN", "CLOSED"] as const).map((s) => ({ value: s, label: t(`areas.cityChoice.${s}`) }))} /> : null}
      {known?.city && !same(known.city, typed) ? <Notice tone="warning">{t("areas.partOf", { city: known.city })}</Notice> : null}
      {ask ? <ImpactLine impact={impact} onRetry={retry} /> : null}
    </ConfirmSheet>
  );
}
