// Tick one checklist line, or take it back, with a note saying where the sign-off is kept (specs/09 §3.4). ADMIN only.
"use client";
import type { AreaCheck, AreaList } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { apiCall } from "../api/index.ts";
import type { SheetProps } from "./sheetProps.ts";

export function ChangeCheck({ area, check, onClose, onChanged, onStale }: Omit<SheetProps, "mayOpen"> & { readonly check: AreaCheck }) {
  const t = useT();
  const action = useAdminAction(onStale);
  const done = !check.done;
  const place = t(`areas.province.${area.province}`);
  return (
    <ConfirmSheet title={t(done ? "areas.tickTitle" : "areas.untickTitle", { place })} confirm={t(done ? "areas.tick" : "areas.untick")} ask="reason" max={500} done={t(done ? "areas.didTick" : "areas.didUntick")} action={action} onClose={onClose}
      effect={<><span className="block font-medium text-ink">{t(`areas.check.${check.key}`)}</span>{t(done ? "areas.tickEffect" : "areas.untickEffect")}</>}
      onConfirm={async (reason) => onChanged(await apiCall<AreaList>("PUT", `/v1/admin/areas/${area.province}/checklist`, { key: check.key, done, reason, expected_version: area.version }))} />
  );
}
