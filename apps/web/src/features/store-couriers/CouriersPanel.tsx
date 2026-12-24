// Settings → Couriers (M11 §4.6, EC-260): the restaurant's own courier accounts. The owner connects, checks and disconnects;
// a manager sees how it stands.
"use client";
import type { CourierAccount, CourierCompany, StoreCouriers } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, Panel, Sheet, Skeleton, StatusChip, toast } from "@maple/ui";
import { useCallback, useEffect, useState } from "react";
import { ConnectCourier } from "./ConnectCourier.tsx";
import { courierProblem, type CourierProblem } from "./courierErrors.ts";
import { couriersApi } from "./couriersApi.ts";
import { CourierUpdates } from "./CourierUpdates.tsx";
import { ProblemNote } from "./ProblemNote.tsx";

type Open = { readonly kind: "connect"; readonly company: CourierCompany } | { readonly kind: "updates" | "disconnect"; readonly account: CourierAccount };

export function CouriersPanel({ storeId, isOwner }: { readonly storeId: string; readonly isOwner: boolean }) {
  const t = useT();
  const [view, setView] = useState<StoreCouriers | "loading" | "error">("loading");
  const [open, setOpen] = useState<Open | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ readonly of: CourierCompany; readonly what: CourierProblem } | null>(null);
  const load = useCallback(() => couriersApi.get(storeId).then(setView, () => setView("error")), [storeId]);
  useEffect(() => { void load(); }, [load]);

  const name = (c: CourierCompany) => t(`couriers.company.${c}`);
  const connected = (next: StoreCouriers, company: CourierCompany) => { setView(next); setOpen(null); setProblem(null); toast({ tone: "success", title: t("couriers.connected", { company: name(company) }) }); };
  const run = async (a: CourierAccount, work: () => Promise<StoreCouriers>, said: (next: StoreCouriers) => { readonly tone: "success" | "danger"; readonly title: string }) => {
    setBusyId(a.id);
    setProblem(null);
    try { const next = await work(); setView(next); toast(said(next)); } catch (e) { setProblem({ of: a.provider, what: courierProblem(e) }); } finally { setBusyId(null); }
  };
  const check = (a: CourierAccount) => run(a, () => couriersApi.check(storeId, a.id), (next) => {
    const good = next.accounts.some((x) => x.id === a.id && x.state === "ACTIVE");
    return { tone: good ? "success" : "danger", title: t(good ? "couriers.checkedGood" : "couriers.checkedBad", { company: name(a.provider) }) };
  });
  const disconnect = (a: CourierAccount) => {
    setOpen(null);
    return run(a, () => couriersApi.disconnect(storeId, a.id), () => ({ tone: "success", title: t("couriers.disconnected", { company: name(a.provider) }) }));
  };

  return (
    <Panel title={t("couriers.title")} description={t("couriers.body")}>
      <div className="flex flex-col gap-4">
        {view === "loading" ? <Skeleton className="h-14 w-full" /> : null}
        {view === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={() => { setView("loading"); void load(); }}>{t("common.actions.retry")}</Button>}>{t("couriers.loadFailed")}</Banner> : null}
        {typeof view === "object" ? <>
          {view.accounts.length === 0 ? <p className="text-[15px] text-ink-muted">{t(view.can_connect.length > 0 ? "couriers.none" : "couriers.notYet")}</p> : (
            <ul className="divide-y divide-line border-y border-line">
              {view.accounts.map((a) => (
                <AccountRow key={a.id} account={a} isOwner={isOwner} busy={busyId === a.id} onCheck={() => void check(a)} onReplace={() => setOpen({ kind: "connect", company: a.provider })}
                  onUpdates={() => setOpen({ kind: "updates", account: a })} onDisconnect={() => setOpen({ kind: "disconnect", account: a })} />
              ))}
            </ul>
          )}
          {problem ? <ProblemNote problem={problem.what} company={problem.of} /> : null}
          {view.finishing > 0 ? <p className="text-sm text-ink-muted">{t("couriers.finishing")}</p> : null}
          {isOwner ? <div className="flex flex-wrap gap-2">{view.can_connect.map((c) => <Button key={c} onClick={() => setOpen({ kind: "connect", company: c })}>{t("couriers.connect", { company: name(c) })}</Button>)}</div>
            : <p className="text-sm text-ink-subtle">{t("couriers.ownerOnly")}</p>}
        </> : null}
      </div>
      {open?.kind === "connect" ? <ConnectCourier storeId={storeId} company={open.company} onClose={() => setOpen(null)} onConnected={(next) => connected(next, open.company)} /> : null}
      {open?.kind === "updates" ? <CourierUpdates storeId={storeId} account={open.account} onClose={() => setOpen(null)} onSaved={setView} /> : null}
      {open?.kind === "disconnect" ? (
        <Sheet open tone="danger" onOpenChange={(o) => !o && setOpen(null)} title={t("couriers.disconnectTitle", { company: name(open.account.provider) })} description={t("couriers.disconnectBody")} closeLabel={t("common.actions.close")}
          footer={<>
            <Button variant="ghost" onClick={() => setOpen(null)}>{t("couriers.keep")}</Button>
            <Button variant="danger" size="lg" onClick={() => void disconnect(open.account)}>{t("couriers.disconnect")}</Button>
          </>}>{null}</Sheet>
      ) : null}
    </Panel>
  );
}

function AccountRow({ account: a, isOwner, busy, onCheck, onReplace, onUpdates, onDisconnect }: {
  readonly account: CourierAccount; readonly isOwner: boolean; readonly busy: boolean;
  readonly onCheck: () => void; readonly onReplace: () => void; readonly onUpdates: () => void; readonly onDisconnect: () => void;
}) {
  const t = useT();
  const company = t(`couriers.company.${a.provider}`);
  const good = a.state === "ACTIVE";
  const real = a.provider !== "MOCK";
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="min-w-40 flex-1">
          <span className="block text-[15px] font-medium text-ink">{company}</span>
          <span className="m-tnum block text-sm text-ink-subtle">
            {[real ? t("couriers.endsWith", { last4: a.ends_with }) : null, a.livemode ? null : t("couriers.test"), a.on_the_road > 0 ? t("couriers.onTheRoad", { count: a.on_the_road }) : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        <StatusChip tone={good ? "success" : "danger"}>{t(`couriers.state.${a.state}`)}</StatusChip>
      </div>
      {good ? null : <p role="alert" className="text-[15px] text-ink">{t("couriers.stopped", { company })}</p>}
      {real && good ? <p className="text-sm text-ink-muted">{t(a.updates.on ? "couriers.updates.on" : "couriers.updates.off")}</p> : null}
      {isOwner ? (
        <div className="flex flex-wrap gap-2">
          {good ? null : <Button variant="primary" busy={busy} onClick={onCheck}>{t("couriers.check")}</Button>}
          {real ? <Button disabled={busy} onClick={onReplace}>{t("couriers.replace")}</Button> : null}
          {real && good ? <Button disabled={busy} onClick={onUpdates}>{t(a.updates.on ? "couriers.updates.again" : "couriers.updates.set")}</Button> : null}
          <Button variant="ghost" disabled={busy} aria-label={`${t("couriers.disconnect")}: ${company}`} onClick={onDisconnect}>{t("couriers.disconnect")}</Button>
        </div>
      ) : null}
    </li>
  );
}
