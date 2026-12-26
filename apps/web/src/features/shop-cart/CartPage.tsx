// /cart (07 UX-005) in the approved look: what is in the order, how it gets to you, the bill, and the way to checkout.
// It is also where a group order starts (the "Group order" entry of the side rail leads here).
"use client";
import type { CartView } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, ArrowLeft02Icon, Icon, PlusSignIcon } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Mode } from "../cart-memory/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { GroupPanel } from "../group-host/index.ts";
import { AtCheckout, BagPay } from "./BagPay.tsx";
import { CartLinesByPerson } from "./CartLines.tsx";
import { Cutlery, KitchenNote, ModePicker } from "./CartOptions.tsx";
import { PixelBag } from "./PixelBag.tsx";
import { useBag, type Bag } from "./useBag.ts";
import "./styles/bag.css";

function ReadyCart({ bag, cart, modes }: { readonly bag: Bag; readonly cart: CartView; readonly modes: readonly Mode[] }) {
  const t = useT();
  const { flow, group } = bag;
  const busy = flow.busy !== null;
  const locked = cart.status === "LOCKED";
  const mode = flow.mode ?? "PICKUP";
  const both = modes.includes("PICKUP") && modes.includes("DELIVERY");
  const menu = `/s/${cart.store.slug}`;
  return (
    <>
      <Link href={menu} className="back-l"><Icon icon={ArrowLeft02Icon} className="i s" />{t("bag.back", { store: cart.store.name })}</Link>
      <header className="wb-pg-h"><h1>{t("bag.title")}</h1></header>
      <div className="bag-cols">
        <div className="bag-main">
          {locked ? <AtCheckout onStartOver={flow.startOver} /> : null}
          <CartLinesByPerson lines={cart.lines} busy={busy || locked} onEdit={(op) => void flow.edit(op)} />
          {locked ? null : <Link href={menu} className="btn plate press bag-more"><Icon icon={PlusSignIcon} className="i s" />{t("shop.cart.addMore")}</Link>}
          {locked || !both ? null : <section className="bag-part" aria-label={t("shop.cart.mode")}><h2>{t("shop.cart.mode")}</h2><ModePicker modes={modes} value={mode} busy={busy} onPick={bag.pickMode} /></section>}
          {locked ? null : <div className="bag-part"><Cutlery on={cart.cutlery} busy={busy} onChange={(on) => void flow.setCutlery(on)} /><KitchenNote cart={cart} busy={busy} onEdit={(op) => void flow.edit(op)} /></div>}
          {locked || !(group.group || group.offered) ? null : <div className="bag-group"><GroupPanel flow={group} store={cart.store.name} /></div>}
        </div>
        <section className="bag-sum" aria-label={t("shop.cart.price")}>
          <div className="bag-sum-h">
            <h2>{cart.store.name}</h2>
            <p className="m">{t(mode === "PICKUP" ? "shop.store.pickup" : "shop.store.delivery")} · {t("shop.bar.items", { count: cart.item_count })}</p>
          </div>
          <BagPay bag={bag} cart={cart} />
        </section>
      </div>
    </>
  );
}

function Lines({ rows }: { readonly rows: number }) {
  return <>{Array.from({ length: rows }, (_, i) => <div key={i} className="bag-sk-l"><span className="sk t" style={{ flex: 1 }} /><span className="sk" style={{ width: 92, height: 36, borderRadius: 99 }} /><span className="sk t" style={{ width: 56 }} /></div>)}</>;
}

/** The page while the cart is on its way, shaped like the page (also the route's loading.tsx). */
export function CartSkeleton() {
  const t = useT();
  return (
    <div aria-busy="true">
      <p role="status" className="cx-sr">{t("shop.cart.loading")}</p>
      <header className="wb-pg-h"><h1>{t("bag.title")}</h1></header>
      <div className="bag-cols">
        <div className="bag-main"><Lines rows={3} /></div>
        <div className="bag-sum">
          <span className="sk t" style={{ width: "60%" }} />
          <div className="bag-sk"><span className="sk t" /><span className="sk t" /><span className="sk t" style={{ width: "70%" }} /><span className="sk" style={{ height: 52, borderRadius: 99 }} /></div>
        </div>
      </div>
    </div>
  );
}

/** An organizer may choose nothing themselves, so a group order runs on an empty cart too. */
function EmptyCart({ bag }: { readonly bag: Bag }) {
  const t = useT();
  return (
    <>
      <div className="bag-nil">
        <PixelBag />
        <h1>{t("shop.cart.emptyTitle")}</h1>
        <p className="m">{t("shop.cart.emptyBody")}</p>
        <Link href="/search" className="btn k lg press">{t("shop.cart.browse")}</Link>
      </div>
      {bag.group.group ? <div className="bag-group"><GroupPanel flow={bag.group} store={bag.saved?.storeName ?? ""} /></div> : null}
    </>
  );
}

function FailedCart({ onRetry }: { readonly onRetry: () => void }) {
  const t = useT();
  return (
    <div className="bag-nil" role="alert">
      <Icon icon={AlertCircleIcon} className="i" />
      <h1>{t("shop.cart.errorTitle")}</h1>
      <p className="m">{t("shop.cart.errorBody")}</p>
      <button type="button" className="btn k lg press" onClick={onRetry}>{t("common.actions.retry")}</button>
    </div>
  );
}

export function CartPage() {
  const t = useT();
  const online = useOnline();
  const bag = useBag({ onCartPage: true });
  const { state } = bag.flow;
  let body: ReactNode;
  if (state.kind === "loading") body = <CartSkeleton />;
  else if (state.kind === "empty") body = <EmptyCart bag={bag} />;
  else if (state.kind === "error") body = <FailedCart onRetry={() => void bag.flow.reload()} />;
  else body = <ReadyCart bag={bag} cart={state.cart} modes={state.saved.modes} />;
  return (
    <main id="main" className="main">
      <div className="bag-pg">
        {online ? null : <p className="bag-note bag-off" role="status">{t("shop.errors.offline")}</p>}
        {body}
      </div>
    </main>
  );
}
