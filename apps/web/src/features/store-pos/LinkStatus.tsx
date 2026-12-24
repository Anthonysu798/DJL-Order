// A linked till: how it is, what happened to the menu, and the way back to the tablet.
"use client";
import type { PosLinkView } from "@maple/contracts";
import { formatDay, formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, Button, buttonVariants, Sheet, StatusChip, toast, type Tone } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { ConnectDeliverect } from "./ConnectDeliverect.tsx";
import { ConnectSquare } from "./ConnectSquare.tsx";
import { posApi, TILL_NAME } from "./posApi.ts";
import { TaxChoices } from "./TaxChoices.tsx";
import { usePosAction } from "./usePosAction.ts";

type LinkInfo = NonNullable<PosLinkView["link"]>;
const TONE: Readonly<Record<LinkInfo["status"], Tone>> = { ACTIVE: "success", NOT_ANSWERING: "warning", ENDING: "neutral", ENDED: "danger", CHOOSE_LOCATION: "warning", WAITING: "warning" };

interface Props { readonly storeId: string; readonly timeZone: string; readonly isOwner: boolean; readonly link: LinkInfo; readonly codeUntil: string | null; readonly onCode: () => void; readonly onView: (v: PosLinkView) => void; readonly onSignIn: () => void }

export function LinkStatus(props: Props) {
  const t = useT();
  const locale = useLocale();
  const { storeId, link, isOwner, timeZone, onSignIn, codeUntil, onCode } = props;
  const pos = TILL_NAME[link.provider];
  const square = link.provider === "SQUARE";
  const works = link.status === "ACTIVE" || link.status === "NOT_ANSWERING";
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-start gap-3">
        <StatusChip tone={TONE[link.status]}>{t(`pos.status.${link.status}`, { pos })}</StatusChip>
        {link.status === "NOT_ANSWERING" ? <Banner tone="warning">{t("pos.notAnswering", { pos })}</Banner> : null}
        {link.status === "ENDING" ? <p className="text-[15px] text-ink-muted">{t("pos.ending", { pos })}</p> : null}
        {link.status === "WAITING" ? <p className="max-w-[65ch] text-[15px] text-ink">{t("pos.deliverect.waiting")}</p> : null}
        {link.status === "ENDED" ? <Banner tone="danger">{t("pos.ended", { pos })}</Banner> : null}
        {works && link.reconnect_by ? <Banner tone="warning">{t("pos.reconnectBy", { date: formatDay(link.reconnect_by, locale, timeZone) })}</Banner> : null}
        {isOwner && square && (link.status === "ENDED" || (works && link.reconnect_by)) ? <ConnectSquare storeId={storeId} again onSignIn={onSignIn} /> : null}
        {isOwner && !square && link.status === "ENDED" ? <ConnectDeliverect storeId={storeId} timeZone={timeZone} codeUntil={codeUntil} onSignIn={onSignIn} onCode={onCode} /> : null}
      </div>
      {works ? <MenuState {...props} /> : null}
      {works && link.menu !== "NOT_SENT" ? <TaxChoices storeId={storeId} pos={pos} onView={props.onView} onSignIn={onSignIn} /> : null}
      {works && square ? <p className="max-w-[65ch] border-t border-line pt-5 text-sm text-ink-subtle">{t("pos.canceledSales")}</p> : null}
      {isOwner && link.status !== "ENDING" ? <LeaveTill {...props} /> : null}
    </div>
  );
}

function MenuState({ storeId, link, timeZone, onView, onSignIn }: Props) {
  const t = useT();
  const locale = useLocale();
  const { busy, run } = usePosAction(onSignIn);
  const pos = TILL_NAME[link.provider];
  const pushed = link.provider === "DELIVERECT"; // Deliverect sends its menu; there is nothing to read on demand
  const sync = () => run(async () => { onView(await posApi.sync(storeId)); toast({ tone: "success", title: t("pos.menu.syncing", { pos }) }); });
  return (
    <section aria-label={t("pos.menu.label")} className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-[15px] font-medium text-ink" role="status">{t(`pos.menu.${link.menu}`, { pos })}</p>
          <p className="text-sm text-ink-subtle">{link.synced_at ? t("pos.menu.synced", { time: formatScheduled(link.synced_at, locale, timeZone) }) : t("pos.menu.never")}</p>
        </div>
        {pushed ? null : <Button size="sm" busy={busy} disabled={link.menu === "READING"} onClick={() => void sync()}>{t("pos.menu.sync")}</Button>}
      </div>
      {pushed ? <p className="max-w-[65ch] text-sm text-ink-muted">{t(link.menu === "NOT_SENT" ? "pos.deliverect.sendMenu" : "pos.deliverect.menuComes")}</p> : null}
      {link.sync_failed ? <Banner tone="warning">{t("pos.menu.failed", { pos })}</Banner> : null}
      {link.menu === "REVIEW" ? <Banner tone="info" action={<Link href="/m/menu" className={buttonVariants({ variant: "secondary" })}>{t("pos.menu.open")}</Link>}>{t("pos.menu.review")}</Banner> : null}
      {link.no_tax > 0 ? <Banner tone="warning">{t("pos.menu.noTax", { count: link.no_tax })}</Banner> : null}
      {link.left_out > 0 ? <Banner tone="info">{t("pos.menu.leftOut", { count: link.left_out })}</Banner> : null}
      {link.no_price > 0 ? <Banner tone="info">{t("pos.menu.noPrice", { count: link.no_price, pos })}</Banner> : null}
    </section>
  );
}

function LeaveTill({ storeId, link, onView, onSignIn }: Props) {
  const t = useT();
  const pos = TILL_NAME[link.provider];
  const [open, setOpen] = useState(false);
  const { busy, run } = usePosAction(() => { setOpen(false); onSignIn(); });
  const leave = () => run(async () => {
    onView(await posApi.tabletOnly(storeId));
    setOpen(false);
    toast({ tone: "success", title: t("pos.leave.done") });
  });
  return (
    <div className="border-t border-line pt-5">
      <Button variant="secondary" onClick={() => setOpen(true)}>{t("pos.leave.action")}</Button>
      {open ? (
        <Sheet open side="center" tone="danger" onOpenChange={(o) => { if (!o) setOpen(false); }} title={t("pos.leave.title", { pos })} description={`${t("pos.leave.body", { pos })}${link.provider === "DELIVERECT" ? ` ${t("pos.deliverect.leave")}` : ""}`} closeLabel={t("common.actions.close")}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)}>{t("pos.leave.keep", { pos })}</Button><Button variant="danger" busy={busy} onClick={() => void leave()}>{t("pos.leave.confirm")}</Button></>}>{null}</Sheet>
      ) : null}
    </div>
  );
}
