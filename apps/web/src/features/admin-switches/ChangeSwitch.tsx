// Change one switch: where, how many live stores it touches, why (specs/09 §3.3). The count comes from the server.
"use client";
import type { CapabilityImpact, CapabilityList, CapabilityState, CapabilitySwitch } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Field } from "@maple/ui";
import { useEffect, useState } from "react";
import { ConfirmSheet, useAdminAction, type OwnWords } from "../admin-actions/index.ts";
import { apiCall } from "../api/index.ts";
import { switchName } from "./switchKeys.ts";

type Kind = CapabilitySwitch["scope_kind"];
const KINDS = ["GLOBAL", "PROVINCE", "CITY", "STORE"] as const satisfies readonly Kind[];
const PROVINCES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];
const START: Readonly<Record<Kind, string>> = { GLOBAL: "*", PROVINCE: "ON", CITY: "", STORE: "" };
/** Only for one store: there "not found" is the id that was typed. */
const WORDS: OwnWords = { NOT_FOUND: "admin.switches.noStore" };
const control = "min-h-12 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink";

const complete = (kind: Kind, v: string) => (kind === "STORE" ? /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v) : v.length > 0);

function useImpact(kind: Kind, value: string): number | null {
  const [impact, setImpact] = useState<{ key: string; n: number } | null>(null);
  const key = `${kind}:${value}`;
  useEffect(() => {
    if (!complete(kind, value)) return;
    const id = setTimeout(() => {
      const q = new URLSearchParams({ scope_kind: kind, scope_value: value });
      apiCall<CapabilityImpact>("GET", `/v1/admin/capabilities/impact?${q.toString()}`).then((r) => setImpact({ key, n: r.live_stores }), () => undefined);
    }, 250);
    return () => clearTimeout(id);
  }, [kind, value, key]);
  return impact?.key === key ? impact.n : null; // an answer for another place never shows
}

export function ChangeSwitch({ s, mayEnable, onClose, onChanged }: { readonly s: CapabilityState; readonly mayEnable: boolean; readonly onClose: () => void; readonly onChanged: (l: CapabilityList) => void }) {
  const t = useT();
  const [kind, setKind] = useState<Kind>("GLOBAL");
  const action = useAdminAction(undefined, kind === "STORE" ? WORDS : undefined);
  const [raw, setRaw] = useState("*");
  const value = raw.trim();
  const [enable, setEnable] = useState(mayEnable && !s.enabled);
  const impact = useImpact(kind, value);
  const ok = complete(kind, value);
  const choose = (k: Kind) => { setKind(k); setRaw(START[k]); };
  return (
    <ConfirmSheet title={t(`admin.switches.key.${switchName(s.key)}`)} effect={t(`admin.switches.effect.${switchName(s.key)}`)} confirm={t(enable ? "admin.switches.confirmOn" : "admin.switches.confirmOff")}
      danger={!enable} ask="reason" max={500} ready={ok} done={t(enable ? "admin.switches.didOn" : "admin.switches.didOff")} action={action} onClose={onClose}
      onConfirm={async (reason) => onChanged(await apiCall<CapabilityList>("PUT", `/v1/admin/capabilities/${s.key}`, { scope_kind: kind, scope_value: value, enabled: enable, reason }))}>
      {mayEnable ? (
        <div role="radiogroup" aria-label={t(`admin.switches.key.${switchName(s.key)}`)} className="flex gap-2">
          {[false, true].map((on) => (
            <label key={String(on)} className="flex min-h-11 flex-1 cursor-pointer items-center gap-2.5 rounded-sm border border-line px-3 text-[15px] text-ink has-checked:border-ink has-checked:font-medium">
              <input type="radio" name="switch-to" className="size-4 accent-(--m-ink)" checked={enable === on} onChange={() => setEnable(on)} />{t(on ? "admin.switches.turnOn" : "admin.switches.turnOff")}
            </label>
          ))}
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="switch-scope" className="text-sm font-medium text-ink">{t("admin.switches.scope")}</label>
        <select id="switch-scope" className={control} value={kind} onChange={(e) => choose(KINDS.find((k) => k === e.target.value) ?? "GLOBAL")}>
          {KINDS.map((k) => <option key={k} value={k}>{t(`admin.switches.scopes.${k}`)}</option>)}
        </select>
      </div>
      {kind === "PROVINCE" ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="switch-province" className="text-sm font-medium text-ink">{t("admin.switches.province")}</label>
          <select id="switch-province" className={control} value={raw} onChange={(e) => setRaw(e.target.value)}>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select>
        </div>
      ) : kind === "CITY" ? <Field label={t("admin.switches.city")} maxLength={80} value={raw} onChange={(e) => setRaw(e.target.value)} />
        : kind === "STORE" ? <Field label={t("admin.switches.store")} hint={t("admin.switches.storeHint")} maxLength={36} value={raw} onChange={(e) => setRaw(e.target.value)} /> : null}
      <p role="status" className="m-tnum text-[15px] font-medium text-ink">{!ok ? t("admin.switches.impactInvalid") : impact === null ? t("admin.switches.impactLoading") : t("admin.switches.impact", { count: impact })}</p>
    </ConfirmSheet>
  );
}
