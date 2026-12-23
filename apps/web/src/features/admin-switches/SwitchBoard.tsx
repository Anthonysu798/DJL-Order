// Kill switches (specs/09 §3): what is on, where it is off, and why. A key is ON only when its "everywhere" row is on.
"use client";
import type { CapabilityKey, CapabilityList, CapabilityState } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Button, PageBody, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { ChangeSwitch } from "./ChangeSwitch.tsx";
import { GROUPS, switchName } from "./switchKeys.ts";

function State({ s }: { readonly s: CapabilityState }) {
  const t = useT();
  const offPlaces = s.switches.filter((x) => x.scope_kind !== "GLOBAL" && !x.enabled).length;
  if (!s.enabled) return <StatusChip tone="danger">{t("admin.switches.off")}</StatusChip>;
  return offPlaces ? <StatusChip tone="warning">{t("admin.switches.partly", { count: offPlaces })}</StatusChip> : <StatusChip tone="success">{t("admin.switches.on")}</StatusChip>;
}

function Row({ s, onChange }: { readonly s: CapabilityState; readonly onChange: () => void }) {
  const t = useT();
  const locale = useLocale();
  const name = switchName(s.key);
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-[15px] font-medium text-ink">{t(`admin.switches.key.${name}`)}</h3>
          <p className="text-sm text-ink-subtle">{t(`admin.switches.effect.${name}`)}</p>
        </div>
        <State s={s} />
        <Button size="sm" className="min-h-11" onClick={onChange} aria-label={`${t("admin.switches.change")}: ${t(`admin.switches.key.${name}`)}`}>{t("admin.switches.change")}</Button>
      </div>
      {s.switches.length ? (
        <ul aria-label={t("admin.switches.places")} className="flex flex-col gap-1 text-sm text-ink-muted">
          {s.switches.map((x) => (
            <li key={`${x.scope_kind}:${x.scope_value}`} className="flex flex-wrap gap-x-2">
              <span className="font-medium text-ink">{x.scope_kind === "GLOBAL" ? t("admin.switches.scopes.GLOBAL") : x.scope_label}: {t(x.enabled ? "admin.switches.on" : "admin.switches.off")}</span>
              <span className="min-w-0 break-words">{t("admin.switches.changed", { time: formatScheduled(x.changed_at, locale, ADMIN_TIME_ZONE), reason: x.reason })}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function SwitchBoard({ initial, theme }: { readonly initial: CapabilityList; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const [list, setList] = useState(initial);
  const [open, setOpen] = useState<CapabilityKey | null>(null);
  const current = list.capabilities.find((c) => c.key === open);
  return (
    <>
      <AdminHeader title={t("admin.switches.title")} theme={theme} />
      <PageBody>
        <p className="-mt-3 max-w-prose text-[15px] text-ink-muted">{t("admin.switches.lead")} {list.may_enable ? null : t("admin.switches.offOnly")}</p>
        {GROUPS.map((g) => (
          <Panel key={g.name} title={t(`admin.switches.group.${g.name}`)} bodyClassName="py-0">
            <ul className="divide-y divide-line">
              {g.keys.map((k) => { const s = list.capabilities.find((c) => c.key === k); return s ? <Row key={k} s={s} onChange={() => setOpen(k)} /> : null; })}
            </ul>
          </Panel>
        ))}
      </PageBody>
      {current ? <ChangeSwitch key={current.key} s={current} mayEnable={list.may_enable} onClose={() => setOpen(null)} onChanged={setList} /> : null}
    </>
  );
}
