// The red button (specs/08 §5, EC-243): a manager stops the store because the food may not be safe. Lifting it is DJL
// Order's job, so the sheet says so before the tap, and the banner says so after it. A stop that failed is never missed: the
// sheet waits for the answer, says why, and leaves a message on the page when it is closed without having worked.
"use client";
import type { StartStopBody, StoreStop } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, dismissToast, Sheet, SheetFault, toast } from "@maple/ui";
import Link from "next/link";
import { useRef, useState } from "react";
import { apiData } from "../api/index.ts";
import { useStore } from "../merchant-shell/index.ts";
import { mayHaveWorked, stopFailureKey, stopFailureOf, type StopFailure } from "./stopFailure.ts";
import { stopPath } from "./StoppedBanner.tsx";

/** Hours back. The server counts them on its own clock: a counter tablet's clock can be hours off. */
const RANGES = { HOUR: 1, DAY: 24, WEEK: 7 * 24 } as const;
type Range = keyof typeof RANGES;
const NOTE_MIN = 10;

function useStop(storeId: string, onStopped: (s: StoreStop) => void) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<StopFailure | null>(null);
  // One tap, one stop: a retry after a lost answer sends the same request with the same key.
  const sent = useRef<{ key: string; text: string } | null>(null);
  const send = async (body: StartStopBody) => {
    const text = JSON.stringify(body);
    if (sent.current?.text !== text) sent.current = { key: crypto.randomUUID(), text };
    setBusy(true);
    setFailed(null);
    try {
      onStopped(await apiData<StoreStop>("POST", stopPath(storeId), body, sent.current.key));
    } catch (e) {
      const now = mayHaveWorked(e) ? await apiData<StoreStop>("GET", stopPath(storeId)).catch(() => null) : null;
      if (now?.stopped) { onStopped(now); return; }
      setFailed(stopFailureOf(e));
      setBusy(false);
    }
  };
  return { busy, failed, send };
}

function StopSheet({ onClose, onStopped }: { readonly onClose: (failed: StopFailure | null) => void; readonly onStopped: (s: StoreStop) => void }) {
  const t = useT();
  const { view } = useStore();
  const [range, setRange] = useState<Range | null>(null);
  const [note, setNote] = useState("");
  const { busy, failed, send } = useStop(view.id, onStopped);
  const words = note.trim();
  const missing = !range ? t("safety.stop.needRange") : words.length < NOTE_MIN ? t("safety.stop.needNote") : null;
  const close = () => {
    onClose(failed);
  };
  return (
    <Sheet open busy={busy} side="center" tone="danger" onOpenChange={(o) => !o && close()} title={t("safety.stop.title")} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={close}>{t("common.actions.cancel")}</Button>
        <Button variant="danger" size="lg" busy={busy} disabled={missing !== null} aria-describedby={missing ? "stop-missing" : undefined}
          onClick={() => { if (range) void send({ note: words, hours_back: RANGES[range] }); }}>{t("safety.stop.confirm")}</Button>
      </>}>
      <div className="flex flex-col gap-5">
        {failed ? <SheetFault>{t(stopFailureKey(failed))} <Link href="/help" className="underline underline-offset-4">{t("safety.stop.reachUs")}</Link></SheetFault> : null}
        <p className="text-[15px] text-ink-muted">{t("safety.stop.body")}</p>
        <fieldset className="flex flex-col" disabled={busy}>
          <legend className="mb-1 text-sm font-medium text-ink">{t("safety.stop.since")}</legend>
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <label key={r} className="-mx-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 text-[15px] text-ink hover:bg-sunken">
              <input type="radio" name="stop-since" value={r} checked={range === r} onChange={() => setRange(r)} className="size-[18px] shrink-0 accent-(--m-ink)" />{t(`safety.stop.range.${r}`)}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="stop-note" className="text-sm font-medium text-ink">{t("safety.stop.note")}</label>
          <textarea id="stop-note" rows={3} maxLength={1000} value={note} disabled={busy} aria-describedby="stop-note-hint" onChange={(e) => setNote(e.target.value)}
            className="rounded-sm border border-field bg-surface px-3 py-2.5 text-[15px] text-ink hover:border-line-strong" />
          <p id="stop-note-hint" className="text-sm text-ink-subtle">{t("safety.stop.noteHint")}</p>
        </div>
        {missing ? <p id="stop-missing" className="text-sm text-ink">{missing}</p> : null}
      </div>
    </Sheet>
  );
}

/** For managers of a store that can sell. A counter tablet signed in as staff doesn't see it. */
export function StopStoreButton({ onStopped }: { readonly onStopped: (s: StoreStop) => void }) {
  const t = useT();
  const { view, role, apply } = useStore();
  const [open, setOpen] = useState(false);
  const said = useRef<number | null>(null);
  const closed = (failed: StopFailure | null) => {
    setOpen(false);
    if (failed) said.current = toast({ tone: "danger", title: t(stopFailureKey(failed)) }); // stays until somebody closes it, or a stop works
  };
  const stopped = (s: StoreStop) => {
    setOpen(false);
    if (said.current !== null) dismissToast(said.current);
    apply({ ...view, status: "SUSPENDED", pause: null });
    onStopped(s);
  };
  if (role === "STAFF" || (view.status !== "LIVE" && view.status !== "PAUSED")) return null;
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>{t("safety.stop.button")}</Button>
      {open ? <StopSheet onClose={closed} onStopped={stopped} /> : null}
    </>
  );
}
