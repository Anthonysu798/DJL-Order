// The top bar: pickup or delivery, the area to look in, search, the cart. On a wide screen the name and the account
// live in the rail; on a phone they come back here. The area is a postal code, a neighbourhood or a city, never a
// street address (AGENTS §5 Privacy), and is kept by the shop-place feature in this tab only.
"use client";
import { useT } from "@maple/i18n";
import { ArrowDown01Icon, Icon, Location01Icon, Search01Icon, ShoppingBag01Icon, UserIcon } from "@maple/ui";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState, type FormEvent } from "react";
import { useSavedCart } from "../cart-memory/index.ts";
import { KitDialog } from "../shop-kit/index.ts";
import { PlaceForm } from "../shop-place/index.ts";
import { isSearchPage, sameFilters, searchHref } from "./shellNav.ts";
import { useShopMode, useShopPlace, withMode } from "./shopChoice.ts";

function ModeSwitch() {
  const t = useT();
  const { mode, setMode } = useShopMode();
  const pickup = mode === "PICKUP";
  return (
    <div className="seg" role="group" aria-label={t("shop.search.mode")}>
      <span className="seg-thumb" style={{ transform: `translateX(${pickup ? "0%" : "100%"})` }} />
      <button type="button" className={pickup ? "seg-b on" : "seg-b"} aria-pressed={pickup} onClick={() => setMode("PICKUP")}>{t("shop.search.pickup")}</button>
      <button type="button" className={pickup ? "seg-b" : "seg-b on"} aria-pressed={!pickup} onClick={() => setMode("DELIVERY")}>{t("shop.search.delivery")}</button>
    </div>
  );
}

function AreaButton() {
  const t = useT();
  const { place, setPlace } = useShopPlace();
  const [open, setOpen] = useState(false);
  const label = place ? place.label ?? t("shop.place.current") : null;
  return (
    <>
      <button type="button" className="addr press" aria-haspopup="dialog" aria-label={label ? t("frame.place.change", { place: label }) : undefined} onClick={() => setOpen(true)}>
        <Icon icon={Location01Icon} className="i" />
        <span>{label ? <b>{label}</b> : t("frame.place.set")}</span>
        <Icon icon={ArrowDown01Icon} className="i s" />
      </button>
      <KitDialog open={open} onOpenChange={setOpen} title={t("shop.search.whereTitle")} description={t("frame.place.lead")} closeLabel={t("common.actions.close")}>
        <PlaceForm initial={place?.label ?? ""} onPlace={(next) => { setPlace(next); setOpen(false); }} />
      </KitDialog>
    </>
  );
}

/** Goes to /search?q=…; with scripts off the form does the same by itself. */
function SearchBox() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { mode, chosen } = useShopMode();
  const input = useRef<HTMLInputElement>(null);
  const asked = isSearchPage(pathname) ? params.get("q") ?? "" : "";
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const words = (input.current?.value ?? "").trim().slice(0, 80);
    router.push(isSearchPage(pathname) ? sameFilters(params, words) : chosen ? withMode(searchHref(words), mode) : searchHref(words));
  };
  return (
    <form className="search" role="search" action="/search" onSubmit={submit}>
      {/* The label makes the whole pill a way into the field. */}
      <label>
        <Icon icon={Search01Icon} className="i" />
        <input ref={input} key={asked} type="search" name="q" defaultValue={asked} maxLength={80} placeholder={t("shop.search.query")} aria-label={t("frame.search.label")} enterKeyHint="search" autoComplete="off" />
      </label>
    </form>
  );
}

function CartButton() {
  const t = useT();
  const count = useSavedCart()?.count ?? 0;
  return (
    <Link className="btn k press cartb" href="/cart" aria-label={t("shop.shell.cartCount", { count })}>
      <Icon icon={ShoppingBag01Icon} className="i" />
      <span className="lbl">{t("shop.shell.cart")}</span>
      {/* A new key each time the number changes, so the badge pops again. */}
      {count > 0 ? <span key={count} className="count bump">{count > 99 ? "99+" : count}</span> : null}
    </Link>
  );
}

export function TopBar({ slim, accountLabel }: { readonly slim: boolean; readonly accountLabel: string }) {
  const t = useT();
  return (
    <header className={slim ? "bar slim" : "bar"}>
      <div className="bar-in">
        <Link className="wm" href="/">{t("common.appName")}</Link>
        {/* These read the address (?mode, ?q); the boundary keeps a statically rendered page possible. */}
        <Suspense fallback={null}><ModeSwitch /><AreaButton /><SearchBox /></Suspense>
        <CartButton />
        <Link className="rnd plate press acct-b" href="/account" aria-label={accountLabel}><Icon icon={UserIcon} className="i" /></Link>
      </div>
    </header>
  );
}
