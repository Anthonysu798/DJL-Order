// Settings → Order screens (08 §7a): who is receiving orders, taking a lost tablet away, and turning this screen into
// the store's own tablet.
"use client";
import type { DeviceRegistered, StoreDevices } from "@maple/contracts";
import { formatClock, formatDay, useLocale, useT } from "@maple/i18n";
import { Banner, Button, Panel, Sheet, Skeleton, StatusChip } from "@maple/ui";
import { useCallback, useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";
import { needsSignIn, SignInAgain } from "../sign-in-again/index.ts";
import { rememberDevice, thisDevice } from "./deviceMemory.ts";

type State = { readonly kind: "loading" | "error" } | { readonly kind: "ready"; readonly devices: StoreDevices["devices"] };
type Ask = { readonly kind: "remove"; readonly id: string; readonly label: string } | { readonly kind: "tablet" };

export function DevicesPanel({ storeId, storeName, timeZone }: { readonly storeId: string; readonly storeName: string; readonly timeZone: string }) {
  const t = useT();
  const locale = useLocale();
  const base = `/v1/merchant/stores/${storeId}/devices` as const;
  const [state, setState] = useState<State>({ kind: "loading" });
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const load = useCallback(() => apiCall<StoreDevices>("GET", base).then((d) => setState({ kind: "ready", devices: d.devices }), () => setState({ kind: "error" })), [base]);
  useEffect(() => { void load(); }, [load]);

  const confirm = async () => {
    if (!ask) return;
    setBusy(true);
    setFailed(false);
    try {
      if (ask.kind === "remove") {
        setState({ kind: "ready", devices: (await apiCall<StoreDevices>("DELETE", `${base}/${ask.id}`)).devices });
      } else {
        const made = await apiCall<DeviceRegistered>("POST", `/v1/merchant/stores/${storeId}/tablet`, { label: thisDevice() });
        rememberDevice(storeId, made.device_id);
        window.location.assign("/m/orders"); // a full load: everything on screen belonged to the manager's sign-in
        return;
      }
      setAsk(null);
    } catch (e) { if (needsSignIn(e)) { setAsk(null); setSignIn(true); } else setFailed(true); }
    setBusy(false);
  };

  return (
    <Panel title={t("settings.devices.title")} description={t("settings.devices.body")}
      actions={<Button size="sm" onClick={() => { setFailed(false); setAsk({ kind: "tablet" }); }}>{t("settings.devices.setUp")}</Button>}>
      {state.kind === "loading" ? <Skeleton className="h-14 w-full" /> : null}
      {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={() => void load()}>{t("common.actions.retry")}</Button>}>{t("settings.devices.loadFailed")}</Banner> : null}
      {state.kind === "ready" && state.devices.length === 0 ? <p className="text-[15px] text-ink-muted">{t("settings.devices.none")}</p> : null}
      {state.kind === "ready" && state.devices.length > 0 ? (
        <ul className="divide-y divide-line border-y border-line">
          {state.devices.map((d) => (
            <li key={d.id} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 flex-1 text-[15px] text-ink">
                {d.label}{d.store_tablet ? <span className="text-ink-subtle"> · {t("settings.devices.tablet")}</span> : null}
              </span>
              <StatusChip tone={d.online ? "success" : "neutral"}>
                {d.online ? t(d.on_shift_since ? "settings.devices.onShift" : "settings.devices.receiving")
                  : d.last_seen_at ? t("settings.devices.lastSeen", { when: `${formatDay(d.last_seen_at, locale, timeZone)}, ${formatClock(d.last_seen_at, locale, timeZone)}` }) : t("settings.devices.never")}
              </StatusChip>
              <Button size="sm" variant="ghost" flush="end" aria-label={t("settings.devices.removeOne", { name: d.label })} onClick={() => { setFailed(false); setAsk({ kind: "remove", id: d.id, label: d.label }); }}>{t("settings.devices.remove")}</Button>
            </li>
          ))}
        </ul>
      ) : null}
      {signIn ? <SignInAgain next="/m/settings" onClose={() => setSignIn(false)} /> : null}
      <Sheet busy={busy} open={ask !== null} tone={ask?.kind === "remove" ? "danger" : "plain"} onOpenChange={(o) => { if (!o) setAsk(null); }} title={ask?.kind === "remove" ? t("settings.devices.removeTitle", { name: ask.label }) : t("settings.devices.setUpTitle")} closeLabel={t("common.actions.close")}
        footer={<Button variant={ask?.kind === "remove" ? "danger" : "primary"} busy={busy} onClick={() => void confirm()}>{ask?.kind === "remove" ? t("settings.devices.removeOne", { name: ask.label }) : t("settings.devices.setUpConfirm")}</Button>}>
        <p className="text-[15px] text-ink-muted">{ask?.kind === "remove" ? t("settings.devices.removeBody") : t("settings.devices.setUpBody", { store: storeName })}</p>
        {failed ? <Banner tone="danger">{t("shell.errors.actionFailed")}</Banner> : null}
      </Sheet>
    </Panel>
  );
}
