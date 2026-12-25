// One role out of the four, each with a line on what it may do (09 §1). Nobody gets a role by default.
"use client";
import { useT } from "@maple/i18n";
import { useId } from "react";
import { ROLE_HINT, STAFF_ROLES, type StaffRole } from "./roles.ts";

interface Props { readonly value: StaffRole | null; readonly current?: StaffRole; readonly onChange: (r: StaffRole) => void }

export function RolePicker({ value, current, onChange }: Props) {
  const t = useT();
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium text-ink">{t("access.role.label")}</legend>
      {STAFF_ROLES.map((r) => (
        <label key={r} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-sm border px-3 py-2.5 ${value === r ? "border-ink" : "border-line hover:border-line-strong"}`}>
          <input type="radio" name={name} value={r} checked={value === r} onChange={() => onChange(r)} className="mt-0.5 size-[18px] shrink-0 accent-(--m-ink)" />
          <span className="min-w-0">
            <span className="block text-[15px] font-medium text-ink">{t(`admin.role.${r}`)}{current === r ? <span className="font-normal text-ink-subtle"> · {t("access.role.current")}</span> : null}</span>
            <span className="block text-sm text-ink-subtle">{t(ROLE_HINT[r])}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
