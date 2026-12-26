// "Your order", the column beside a restaurant's menu (approved board "Restaurant"): this browser's saved cart with
// steppers, pickup or delivery, the bill as the server quotes it, and the step to checkout. It takes no props: it reads
// the saved cart and follows it, so a dish added on the menu shows up here by itself. Below 1100 px the design hides
// the column (the "View cart" bar and /cart take over); a hidden panel asks the server nothing.
"use client";
import type { CartView, QuoteView } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, Tick02Icon } from "@maple/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Mode } from "../cart-memory/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { AtCheckout, BagPay } from "./BagPay.tsx";
import { CartLinesByPerson } from "./CartLines.tsx";
import { ModePicker } from "./CartOptions.tsx";
import { PixelBag } from "./PixelBag.tsx";
import { grownLine, useBag, type Bag } from "./useBag.ts";
import "./styles/bag.css";

const ADDED_MS = 2200; // as long as the tick in the bag stays
export interface Added { readonly name: string; readonly turn: number }

function PanelSkeleton() {
  const t = useT();
  return (
    <div className="bag-sk" aria-busy="true">
      <p role="status" className="cx-sr">{t("shop.cart.loading")}</p>
      <span className="sk t" style={{ width: "55%" }} />
      {[0, 1].map((i) => <div key={i} className="bag-sk-l"><span className="sk t" style={{ flex: 1 }} /><span className="sk" style={{ width: 92, height: 36, borderRadius: 99 }} /><span className="sk t" style={{ width: 48 }} /></div>)}
      <span className="sk t" style={{ width: "100%" }} />
      <span className="sk" style={{ height: 52, borderRadius: 99 }} />
    </div>
  );
}

/** "Pickup, ready about 6:40 p.m." when the quote says when; the time is the restaurant's own clock. */
function readiness(cart: CartView, quote: QuoteView | null, t: ReturnType<typeof useT>, locale: ReturnType<typeof useLocale>): string | null {
  if (!quote || quote.fulfillment !== "PICKUP" || !quote.estimated_ready_at || !cart.store.timezone) return null;
  return t("bag.readyAbout", { time: formatClock(quote.estimated_ready_at, locale, cart.store.timezone) });
}

function ReadyPanel({ bag, cart, modes, notice }: { readonly bag: Bag; readonly cart: CartView; readonly modes: readonly Mode[]; readonly notice: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  const { flow } = bag;
  const locked = cart.status === "LOCKED";
  const ready = readiness(cart, flow.quote, t, locale);
  const both = modes.includes("PICKUP") && modes.includes("DELIVERY");
  return (
    <>
      <p className="m bag-sub">{t("shop.cart.from", { store: cart.store.name })}</p>
      {ready ? <p className="m bag-sub">{ready}</p> : null}
      {notice}
      {locked ? <AtCheckout onStartOver={flow.startOver} /> : null}
      <CartLinesByPerson dense lines={cart.lines} busy={flow.busy !== null || locked} onEdit={(op) => void flow.edit(op)} />
      {locked || !both ? null : <div className="bag-mode"><ModePicker modes={modes} value={flow.mode ?? "PICKUP"} busy={flow.busy !== null} onPick={bag.pickMode} /></div>}
      <BagPay bag={bag} cart={cart} />
    </>
  );
}

/** The panel's inside for a given state. `added`: the dish that just landed, named for a moment. */
export function PanelView({ bag, added, online }: { readonly bag: Bag; readonly added: Added | null; readonly online: boolean }) {
  const t = useT();
  const { flow } = bag;
  const { state } = flow;
  const cart = state.kind === "ready" ? state.cart : null;
  const mine = cart !== null && cart.status === "OPEN" && cart.lines.some((l) => l.for_person === null);
  const notice = <div role="status">{added ? <p className="bag-added"><Icon icon={Tick02Icon} className="i s" />{t("bag.added", { name: added.name })}</p> : null}</div>;
  return (
    <>
      <div className="bag-h">
        <PixelBag hop={added?.turn ?? null} />
        <h2>{t("bag.title")}</h2>
        {mine ? <button type="button" className="bag-txt" aria-disabled={flow.busy !== null || undefined} onClick={() => { if (flow.busy === null) void flow.clear(); }}>{t("bag.clear")}</button> : null}
      </div>
      {state.kind === "ready" ? null : notice}
      {online ? null : <p className="bag-note">{t("shop.errors.offline")}</p>}
      {state.kind === "loading" ? <PanelSkeleton /> : null}
      {state.kind === "empty" ? <div className="bag-nil"><PixelBag /><p className="t">{t("bag.emptyTitle")}</p><p className="m">{t("bag.emptyBody")}</p></div> : null}
      {state.kind === "error" ? (
        <div className="bag-nil" role="alert">
          <Icon icon={AlertCircleIcon} className="i" />
          <p className="t">{t("shop.cart.errorTitle")}</p><p className="m">{t("shop.cart.errorBody")}</p>
          <button type="button" className="btn k press" onClick={() => void flow.reload()}>{t("common.actions.retry")}</button>
        </div>
      ) : null}
      {state.kind === "ready" ? <ReadyPanel bag={bag} cart={state.cart} modes={state.saved.modes} notice={notice} /> : null}
    </>
  );
}

const NONE: CartView["lines"] = [];

/** Names the dish the menu just added. The panel's own steppers say nothing: the number beside them already changed. */
function useAdded(bag: Bag) {
  const [added, setAdded] = useState<Added | null>(null);
  const before = useRef<CartView["lines"] | null>(null);
  const own = useRef<string | null>(null); // the line this panel's stepper just raised
  const turn = useRef(0);
  const { state } = bag.flow;
  const lines = state.kind === "ready" ? state.cart.lines : state.kind === "empty" ? NONE : null;
  useEffect(() => {
    if (lines === null) return;
    const grown = grownLine(before.current, lines);
    const ours = grown !== null && grown.line_id === own.current;
    before.current = lines;
    own.current = null;
    if (!grown || ours) return;
    turn.current += 1;
    setAdded({ name: grown.name, turn: turn.current });
  }, [lines]);
  useEffect(() => {
    if (!added) return;
    const id = setTimeout(() => setAdded(null), ADDED_MS);
    return () => clearTimeout(id);
  }, [added]);
  return { added, markOwn: (lineId: string) => { own.current = lineId; } };
}

function LivePanel() {
  const bag = useBag();
  const online = useOnline();
  const { added, markOwn } = useAdded(bag);
  const flow: Bag["flow"] = { ...bag.flow, edit: (op) => { if (op.op === "set_quantity") markOwn(op.line_id); return bag.flow.edit(op); } };
  return <PanelView bag={{ ...bag, flow }} added={added} online={online} />;
}

export function CartPanel() {
  const t = useT();
  const box = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof ResizeObserver === "undefined") { setShown(true); return; }
    const watch = new ResizeObserver(() => setShown(el.offsetWidth > 0)); // display:none has no width
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <aside ref={box} className="bag-panel" aria-label={t("bag.title")}>
      {shown ? <LivePanel /> : <><div className="bag-h"><PixelBag /><h2>{t("bag.title")}</h2></div><PanelSkeleton /></>}
    </aside>
  );
}
