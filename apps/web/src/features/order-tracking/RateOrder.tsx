// "How was it?" on a finished order (07 §15): five stars for the food, five for the delivery. Shown only when the server says this order
// can be rated, and it can be changed for thirty days. Radio buttons underneath, so arrow keys and screen readers work as usual.
"use client";
import type { OrderRating, RateOrderBody } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Icon, StarIcon } from "@maple/ui";
import { useEffect, useState } from "react";
import { trackingApi } from "./trackingApi.ts";

const FIVE = [1, 2, 3, 4, 5] as const;

export function Stars({ name, label, value, onPick }: { readonly name: string; readonly label: string; readonly value: number | null; readonly onPick: (n: number) => void }) {
  const t = useT();
  return (
    <fieldset className="trk-stars">
      <legend>{label}</legend>
      {FIVE.map((n) => (
        <label key={n} className={value !== null && n <= value ? "on" : undefined}>
          <input type="radio" name={name} value={n} checked={value === n} onChange={() => onPick(n)} />
          <span className="cx-sr">{t("track.rate.stars", { count: n })}</span>
          <Icon icon={StarIcon} size={28} strokeWidth={1.6} />
        </label>
      ))}
    </fieldset>
  );
}

export interface RateOrderProps { readonly orderId: string; readonly token: string | null; readonly storeName: string }

export function RateOrder({ orderId, token, storeName }: RateOrderProps) {
  const [saved, setSaved] = useState<OrderRating | null>(null);
  useEffect(() => {
    let live = true;
    trackingApi.rating(orderId, token).then((r) => { if (live) setSaved(r.rating); }, () => undefined); // no stars is no trouble for the page
    return () => { live = false; };
  }, [orderId, token]);
  return saved ? <RateCard saved={saved} storeName={storeName} onSave={async (body) => { setSaved(await trackingApi.rate(orderId, token, body)); }} /> : null;
}

export function RateCard({ saved, storeName, onSave }: { readonly saved: OrderRating; readonly storeName: string; readonly onSave: (body: RateOrderBody) => Promise<void> }) {
  const t = useT();
  const [food, setFood] = useState(saved.food);
  const [delivery, setDelivery] = useState(saved.delivery ?? null);
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const changed = food !== saved.food || delivery !== (saved.delivery ?? null);
  const send = async () => {
    if (food === null || state === "busy") return;
    setState("busy");
    try { await onSave({ food, ...(delivery === null ? {} : { delivery }) }); setState("done"); } catch { setState("failed"); }
  };
  return (
    <section aria-labelledby="track-rate" className="wb-card wb-pad trk-sec trk-rate">
      <h2 id="track-rate">{t("track.rate.title")}</h2>
      <p className="m">{t("track.rate.lead", { store: storeName })}</p>
      <Stars name="food" label={t("track.rate.food")} value={food} onPick={(n) => { setFood(n); setState("idle"); }} />
      {saved.delivery === undefined ? null : <Stars name="delivery" label={t("track.rate.delivery")} value={delivery} onPick={(n) => { setDelivery(n); setState("idle"); }} />}
      {saved.food === null || changed ? (
        <div className="wb-act">
          <button type="button" className="btn k d press" disabled={food === null} aria-disabled={state === "busy" || undefined} onClick={() => void send()}>{t(saved.food === null ? "track.rate.send" : "track.rate.change")}</button>
        </div>
      ) : null}
      <p role="status" className={state === "failed" ? "err" : "m"}>{state === "done" ? t("track.rate.thanks") : state === "failed" ? t("track.rate.failed") : ""}</p>
    </section>
  );
}
