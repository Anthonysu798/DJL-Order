// At the door: the address, the customer's note, and how it ended — their 4-digit code, left at the door when they asked
// for that, or no code with a reason that the restaurant sees (DLV-017). Five wrong codes leave only the reason.
"use client";
import type { DriverDeliverBody, NoCodeReason } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Button, buttonVariants, CallIcon, ChoiceChips, Field, Icon, LocationIcon, Sheet } from "@maple/ui";
import { useState } from "react";
import { driverApi } from "./driverApi.ts";
import { mapLink } from "./mapLink.ts";
import type { StepProps } from "./PickupStep.tsx";

const REASONS: readonly NoCodeReason[] = ["CUSTOMER_HAS_NO_CODE", "HANDED_TO_SOMEONE_ELSE", "LEFT_SAFE_PLACE"];

export function DropStep({ delivery: d, page, blocked }: StepProps) {
  const t = useT();
  const locale = useLocale();
  const [noCode, setNoCode] = useState(false);
  const to = d.dropoff;
  const finish = (body: DriverDeliverBody) => page.step((token) => driverApi.delivered(token, body), (r) => r.delivery);
  const atDoor = to?.leave_at_door ?? false;
  return (
    <section aria-labelledby="step" className="flex flex-col gap-6 border-t border-line pt-6">
      <div>
        <h1 id="step" className="text-[32px] leading-[1.15] font-bold tracking-[-0.02em] break-words text-ink">{t("driver.page.drop.title", { name: d.customer_label })}</h1>
        {d.dropoff_by ? <p className="m-tnum mt-1 text-base text-ink-muted">{t("driver.page.drop.by", { time: formatClock(d.dropoff_by, locale, d.store_timezone) })}</p> : null}
      </div>
      {to ? (
        <div className="flex flex-col gap-4 rounded-md border border-line-strong p-4">
          <address className="text-xl leading-snug break-words text-ink not-italic">
            {to.line2 ? <span className="block font-medium">{to.line2}</span> : null}
            <span className="block font-medium">{to.line1}</span>
            <span className="block text-base text-ink-muted">{to.city}, {to.province} {to.postal_code}</span>
          </address>
          {to.notes ? <div><p className="text-sm text-ink-subtle">{t("driver.page.drop.notes")}</p><p className="text-base break-words text-ink">{to.notes}</p></div> : null}
          {atDoor ? <p className="text-base font-medium text-ink">{t("driver.page.drop.leaveAtDoor")}</p> : null}
          <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
            <a href={mapLink(to)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "secondary", shape: "key" })}><Icon icon={LocationIcon} />{t("driver.page.drop.map")}</a>
            {to.phone_e164 ? <a href={`tel:${to.phone_e164}`} className={buttonVariants({ variant: "secondary", shape: "key" })}><Icon icon={CallIcon} />{t("driver.page.drop.call")}</a> : null}
          </div>
        </div>
      ) : null}
      {atDoor ? <Button variant="primary" size="lg" shape="key" className="w-full" busy={page.busy} disabled={blocked} onClick={() => void finish({ how: "LEFT_AT_DOOR" })}>{t("driver.page.leave.action")}</Button> : null}
      <CodeEntry left={d.code_attempts_left} name={d.customer_label} lead={!atDoor} busy={page.busy} blocked={blocked}
        onCode={async (code) => { const r = await finish({ how: "CODE", code }); return r === null || r.result === "DELIVERED"; }} />
      <Button shape="key" className="w-full" variant={d.code_attempts_left === 0 && !atDoor ? "primary" : "ghost"} disabled={blocked} onClick={() => setNoCode(true)}>{t("driver.page.noCode.open")}</Button>
      {noCode ? <NoCodeSheet busy={page.busy} onClose={() => setNoCode(false)} onConfirm={(reason) => { setNoCode(false); void finish({ how: "NO_CODE", reason }); }} /> : null}
    </section>
  );
}

function CodeEntry({ left, name, lead, busy, blocked, onCode }: {
  readonly left: number; readonly name: string; readonly lead: boolean; readonly busy: boolean; readonly blocked: boolean; readonly onCode: (code: string) => Promise<boolean>;
}) {
  const t = useT();
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  if (left === 0) return <p role="alert" className="text-base font-medium text-ink">{t("driver.page.code.locked")}</p>;
  const send = async () => { const settled = await onCode(code); setWrong(!settled); if (!settled) setCode(""); };
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (code.length === 4 && !blocked) void send(); }}>
      <Field label={t("driver.page.code.label")} hint={t("driver.page.code.hint", { name })} error={wrong ? <span role="alert">{t("driver.page.code.wrong", { count: left })}</span> : null}
        inputMode="numeric" autoComplete="off" maxLength={4} value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 4)); setWrong(false); }}
        inputClassName="m-tnum min-h-14 text-center text-2xl tracking-[0.4em]" />
      <Button type="submit" variant={lead ? "primary" : "secondary"} size="lg" shape="key" className="w-full" busy={busy} disabled={blocked || code.length !== 4}>{t("driver.page.code.action")}</Button>
    </form>
  );
}

function NoCodeSheet({ busy, onClose, onConfirm }: { readonly busy: boolean; readonly onClose: () => void; readonly onConfirm: (reason: NoCodeReason) => void }) {
  const t = useT();
  const [reason, setReason] = useState<NoCodeReason | null>(null);
  return (
    <Sheet busy={busy} open plain onOpenChange={(o) => !o && onClose()} side="center" title={t("driver.page.noCode.title")} description={t("driver.page.noCode.body")} closeLabel={t("common.actions.close")}
      footer={<Button variant="primary" size="lg" shape="key" className="w-full" busy={busy} disabled={!reason} onClick={() => reason && onConfirm(reason)}>{t("driver.page.noCode.action")}</Button>}>
      <ChoiceChips label={t("driver.page.noCode.label")} layout="list" value={reason} onChange={setReason} choices={REASONS.map((r) => ({ value: r, label: t(`driver.page.noCode.reason.${r}`) }))} />
    </Sheet>
  );
}
