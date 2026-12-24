// The red button (specs/08 §5, EC-243): a manager stops the store because the food may not be safe. Lifting it is DJL
// Order's job, so the sheet says so before the tap, and the banner says so after it.
"use client";
import type { StartStopBody, StoreStop } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, Button, Sheet } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiData } from "../api/index.ts";
import { useStore } from "../merchant-shell/index.ts";

const HOUR = 3_600_000;
const RANGES = { HOUR, DAY: 24 * HOUR, WEEK: 7 * 24 * HOUR } as const;
type Range = keyof typeof RANGES;
const pathOf = (storeId: string) => `/v1/merchant/stores/${storeId}/stop` as const;

function StopSheet({ onClose, onStopped }: { readonly onClose: () => void; readonly onStopped: (s: StoreStop) => void }) {
  const t = useT();
  const { view } = useStore();
  const [range, setRange] = useState<Range | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // One tap, one stop: a retry after a lost answer sends the same request with the same key.
  const sent = useRef<{ key: string; text: string; body: StartStopBody } | null>(null);
  const send = async () => {
    if (!range) return;
    const text = `${range}:${note.trim()}`;
    if (sent.current?.text !== text) sent.current = { key: crypto.randomUUID(), text, body: { note: note.trim(), orders_since: new Date(Date.now() - RANGES[range]).toISOString() } };
    setBusy(true);
    setFailed(false);
    try {
      onStopped(await apiData<StoreStop>("POST", pathOf(view.id), sent.current.body, sent.current.key));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <Sheet open side="center" tone="danger" onOpenChange={(o) => !o && onClose()} title={t("safety.stop.title")} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.actions.cancel")}</Button>
        <Button variant="danger" size="lg" busy={busy} disabled={!range || note.trim().length < 10} onClick={() => void send()}>{t("safety.stop.confirm")}</Button>
      </>}>
      <div className="flex flex-col gap-5">
        {failed ? <Banner tone="danger">{t("safety.stop.failed")} <Link href="/help" className="underline underline-offset-4">{t("safety.stop.reachUs")}</Link></Banner> : null}
        <p className="text-[15px] text-ink-muted">{t("safety.stop.body")}</p>
        <fieldset className="flex flex-col">
          <legend className="mb-1 text-sm font-medium text-ink">{t("safety.stop.since")}</legend>
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <label key={r} className="-mx-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 text-[15px] text-ink hover:bg-sunken">
              <input type="radio" name="stop-since" value={r} checked={range === r} onChange={() => setRange(r)} className="size-[18px] shrink-0 accent-(--m-ink)" />{t(`safety.stop.range.${r}`)}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="stop-note" className="text-sm font-medium text-ink">{t("safety.stop.note")}</label>
          <textarea id="stop-note" rows={3} maxLength={1000} value={note} aria-describedby="stop-note-hint" onChange={(e) => setNote(e.target.value)}
            className="rounded-sm border border-field bg-surface px-3 py-2.5 text-[15px] text-ink hover:border-line-strong" />
          <p id="stop-note-hint" className="text-sm text-ink-subtle">{t("safety.stop.noteHint")}</p>
        </div>
      </div>
    </Sheet>
  );
}

/** For managers of a store that can sell. A counter tablet signed in as staff doesn't see it. */
export function StopStoreButton({ onStopped }: { readonly onStopped: () => void }) {
  const t = useT();
  const { view, role, apply } = useStore();
  const [open, setOpen] = useState(false);
  if (role === "STAFF" || (view.status !== "LIVE" && view.status !== "PAUSED")) return null;
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>{t("safety.stop.button")}</Button>
      {open ? <StopSheet onClose={() => setOpen(false)} onStopped={() => { setOpen(false); apply({ ...view, status: "SUSPENDED", pause: null }); onStopped(); }} /> : null}
    </>
  );
}

/** Shown while a stop is open, to everyone on the board. */
export function StoppedBanner() {
  const t = useT();
  const locale = useLocale();
  const { view } = useStore();
  const suspended = view.status === "SUSPENDED";
  const [since, setSince] = useState<string | null>(null);
  useEffect(() => {
    if (!suspended) return;
    let current = true;
    apiData<StoreStop>("GET", pathOf(view.id)).then((s) => { if (current) setSince(s.since); }, () => undefined);
    return () => { current = false; };
  }, [suspended, view.id]);
  if (!suspended || !since) return null;
  return <Banner tone="danger">{t("safety.stop.stopped", { store: view.name, time: formatScheduled(since, locale, view.timezone) })}</Banner>;
}
