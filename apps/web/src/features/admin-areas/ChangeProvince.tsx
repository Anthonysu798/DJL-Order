// Open or close a province: the choice, what it would do, and why (specs/09 §3.4). A province with an open checklist line
// can't be opened; the server says the same.
"use client";
import type { AreaList } from "@maple/contracts";
import { formatList, useLocale, useT } from "@maple/i18n";
import { Notice, RadioRows } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { apiCall } from "../api/index.ts";
import { ImpactLine } from "./ImpactLine.tsx";
import { choicesFor, wireOf, type ProvinceChoice } from "./provinceChoice.ts";
import type { SheetProps } from "./sheetProps.ts";
import { useAreaImpact } from "./useAreaImpact.ts";

export function ChangeProvince({ area, mayOpen, onClose, onChanged, onStale }: SheetProps) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction(onStale);
  const choices = choicesFor(area, mayOpen);
  const [choice, setChoice] = useState<ProvinceChoice>(choices[0] ?? "CLOSED");
  const wire = wireOf(choice);
  const { impact, retry } = useAreaImpact({ province: area.province, ...wire });
  const missing = wire.status === "OPEN" && area.status === "CLOSED" ? area.checklist.filter((c) => !c.done) : [];
  const closing = wire.status === "CLOSED";
  return (
    <ConfirmSheet title={t(`areas.province.${area.province}`)} effect={t("areas.lead")} confirm={t(closing ? "areas.confirmClose" : area.status === "CLOSED" ? "areas.confirmOpen" : "areas.save")} danger={closing}
      ask="reason" max={500} ready={missing.length === 0 && typeof impact === "object"} done={t(closing ? "areas.didClose" : area.status === "CLOSED" ? "areas.didOpen" : "areas.didSave")} action={action} onClose={onClose}
      onConfirm={async (reason) => onChanged(await apiCall<AreaList>("PUT", `/v1/admin/areas/${area.province}`, { ...wire, reason, expected_version: area.version }))}>
      <RadioRows label={t("areas.newState")} value={choice} onChange={setChoice}
        rows={choices.map((c) => ({ value: c, label: t(`areas.choice.${c}`), ...(c === "CLOSED" ? {} : { note: t(`areas.choice.${c}_NOTE`) }) }))} />
      {missing.length > 0 ? <Notice tone="warning">{t("areas.missing", { list: formatList(missing.map((c) => t(`areas.check.${c.key}`)), locale) })}</Notice> : <ImpactLine impact={impact} onRetry={retry} />}
    </ConfirmSheet>
  );
}
