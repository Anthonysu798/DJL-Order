// Two sheets for the restaurant's own deliveries (05 §5): who takes the order, and how it ended when the driver could not
// finish it on their phone.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Banner, Button, buttonVariants, ChoiceChips, Sheet, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { useDrivers } from "../store-drivers/index.ts";

interface SheetProps { readonly order: BoardOrder; readonly busy: boolean; readonly onClose: () => void }

export function DriverSheet({ order, storeId, busy, onClose, onConfirm }: SheetProps & { readonly storeId: string; readonly onConfirm: (driverId: string) => void }) {
  const t = useT();
  const { state, reload } = useDrivers(storeId);
  const current = order.delivery?.driver_id ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const active = state.kind === "ready" ? state.drivers.filter((d) => d.status === "ACTIVE" && d.driver_id !== current) : [];
  const chosen = active.find((d) => d.driver_id === picked) ?? null;
  const none = state.kind === "ready" && active.length === 0;
  return (
    <Sheet busy={busy} open onOpenChange={(o) => !o && onClose()} title={t("driver.board.assignTitle", { code: order.short_code })} description={t("driver.board.assignHint")}
      closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.actions.cancel")}</Button>
        {none ? <Link href="/m/settings" className={buttonVariants({ variant: "primary", size: "lg" })}>{t("driver.board.toSettings")}</Link> : (
          <Button variant="primary" size="lg" busy={busy} disabled={!chosen} onClick={() => chosen && onConfirm(chosen.driver_id)}>
            {chosen ? t("driver.board.confirm", { name: chosen.name }) : t("driver.board.assign")}
          </Button>
        )}
      </>}>
      {state.kind === "loading" ? <div className="flex flex-col gap-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div> : null}
      {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={() => void reload()}>{t("common.actions.retry")}</Button>}>{t("driver.list.loadFailed")}</Banner> : null}
      {none ? <p className="text-[15px] text-ink-muted">{t("driver.board.none")}</p> : null}
      {active.length > 0 ? (
        <ChoiceChips label={t("driver.list.title")} layout="list" value={picked} onChange={setPicked}
          choices={active.map((d) => ({ value: d.driver_id, label: d.on_delivery ? t("driver.board.busy", { name: d.name }) : d.name }))} />
      ) : null}
    </Sheet>
  );
}

/** Agrees to exactly the rise on this screen; the server refuses any other. */
export function BookCourierSheet({ order, busy, onClose, onConfirm }: SheetProps & { readonly onConfirm: (riseCents: number) => void }) {
  const t = useT();
  const locale = useLocale();
  const rise = order.delivery?.price_rise_cents ?? 0;
  const amount = formatCents(rise, locale);
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t("couriers.board.title", { amount })} description={t("couriers.board.text", { amount, code: order.short_code })} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" onClick={onClose}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" size="lg" busy={busy} disabled={rise === 0} onClick={() => onConfirm(rise)}>{t("couriers.board.confirm", { amount })}</Button>
      </>}>{null}</Sheet>
  );
}

const RESULTS = ["DELIVERED", "NOT_DELIVERED"] as const;
export type DeliveryResult = (typeof RESULTS)[number];

export function CloseDeliverySheet({ order, busy, onClose, onConfirm }: SheetProps & { readonly onConfirm: (result: DeliveryResult) => void }) {
  const t = useT();
  const [result, setResult] = useState<DeliveryResult | null>(null);
  return (
    <Sheet busy={busy} open onOpenChange={(o) => !o && onClose()} title={t("driver.board.closeTitle", { code: order.short_code })} description={t("driver.board.closeHint")}
      closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" size="lg" busy={busy} disabled={!result} onClick={() => result && onConfirm(result)}>{t("driver.board.closeConfirm", { code: order.short_code })}</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <ChoiceChips label={t("driver.board.close")} layout="list" value={result} onChange={setResult} choices={RESULTS.map((r) => ({ value: r, label: t(`driver.board.result.${r}`) }))} />
        {result === "NOT_DELIVERED" ? <p className="text-[15px] text-ink-muted">{t("driver.board.notDelivered")}</p> : null}
      </div>
    </Sheet>
  );
}
