// Settings → Your drivers (05 §5, 08 §4.5). Managers add, confirm and remove; the numbers show their last four digits.
"use client";
import type { DriverCodeSent, StoreDriver } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AddIcon, Banner, Button, Panel, Sheet, Skeleton, StatusChip } from "@maple/ui";
import { useState } from "react";
import { AddDriver, DriverCode } from "./AddDriver.tsx";
import { driverErrorKey } from "./driverErrors.ts";
import { driversApi } from "./driversApi.ts";
import { useDrivers } from "./useDrivers.ts";

type Open = { readonly kind: "add" } | { readonly kind: "code"; readonly sent: DriverCodeSent } | { readonly kind: "remove"; readonly driver: StoreDriver };
interface Notice { readonly tone: "info" | "danger"; readonly text: string }

export function DriversPanel({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const { state, reload } = useDrivers(storeId);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const close = () => setOpen(null);
  const confirmed = (d: StoreDriver) => { close(); setNotice({ tone: "info", text: t("driver.list.added", { name: d.name }) }); void reload(); };
  const run = async (d: StoreDriver, work: () => Promise<void>) => {
    setBusyId(d.driver_id);
    setNotice(null);
    try { await work(); } catch (e) { setNotice({ tone: "danger", text: t(driverErrorKey(e), { name: d.name }) }); } finally { setBusyId(null); }
  };
  const resend = (d: StoreDriver) => run(d, async () => setOpen({ kind: "code", sent: await driversApi.resend(storeId, d.driver_id) }));
  const remove = (d: StoreDriver) => run(d, async () => {
    close();
    await driversApi.remove(storeId, d.driver_id);
    setNotice({ tone: "info", text: t("driver.list.removed", { name: d.name }) });
    await reload();
  });
  return (
    <Panel title={t("driver.list.title")} description={t("driver.list.body")} actions={<Button size="sm" icon={AddIcon} onClick={() => { setNotice(null); setOpen({ kind: "add" }); }}>{t("driver.list.add")}</Button>}>
      <div className="flex flex-col gap-3">
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        {state.kind === "loading" ? <Skeleton className="h-14 w-full" /> : null}
        {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={() => void reload()}>{t("common.actions.retry")}</Button>}>{t("driver.list.loadFailed")}</Banner> : null}
        {state.kind === "ready" && state.drivers.length === 0 ? <p className="text-[15px] text-ink-muted">{t("driver.list.empty")}</p> : null}
        {state.kind === "ready" && state.drivers.length > 0 ? (
          <ul className="divide-y divide-line border-y border-line">
            {state.drivers.map((d) => <DriverRow key={d.driver_id} driver={d} busy={busyId === d.driver_id} onResend={() => void resend(d)} onRemove={() => setOpen({ kind: "remove", driver: d })} />)}
          </ul>
        ) : null}
      </div>
      {open?.kind === "add" ? <AddDriver storeId={storeId} onClose={close} onChanged={() => void reload()} onConfirmed={confirmed} /> : null}
      {open?.kind === "code" ? <DriverCode storeId={storeId} sent={open.sent} onSent={(sent) => setOpen({ kind: "code", sent })} onClose={close} onConfirmed={confirmed} /> : null}
      {open?.kind === "remove" ? (
        <Sheet open onOpenChange={(o) => !o && close()} title={t("driver.list.removeTitle", { name: open.driver.name })} description={t("driver.list.removeBody")} closeLabel={t("common.actions.close")}
          footer={<>
            <Button variant="ghost" onClick={close}>{t("driver.list.keep")}</Button>
            <Button variant="danger" size="lg" onClick={() => void remove(open.driver)}>{t("driver.list.removeOne", { name: open.driver.name })}</Button>
          </>} >{null}</Sheet>
      ) : null}
    </Panel>
  );
}

function DriverRow({ driver: d, busy, onResend, onRemove }: { readonly driver: StoreDriver; readonly busy: boolean; readonly onResend: () => void; readonly onRemove: () => void }) {
  const t = useT();
  const waiting = d.status === "INVITED";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <span className="min-w-40 flex-1">
        <span className="block truncate text-[15px] font-medium text-ink" title={d.name}>{d.name}</span>
        <span className="m-tnum block text-sm text-ink-subtle">{t("driver.list.phone", { last4: d.phone_last4 })}</span>
      </span>
      <StatusChip tone={waiting ? "warning" : d.on_delivery ? "accent" : "success"}>{waiting ? t("driver.list.status.INVITED") : t(d.on_delivery ? "driver.list.status.onDelivery" : "driver.list.status.ACTIVE")}</StatusChip>
      <span className="flex gap-1.5">
        {waiting ? <Button size="sm" busy={busy} onClick={onResend}>{t("driver.list.resend")}</Button> : null}
        <Button size="sm" variant="ghost" flush="end" disabled={busy} aria-label={t("driver.list.removeOne", { name: d.name })} onClick={onRemove}>{t("driver.list.remove")}</Button>
      </span>
    </li>
  );
}
