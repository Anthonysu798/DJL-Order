// Who this is and whether they are taking orders, before anything else on the page: cover, logo, name, where, open or
// not, then the figures that matter before a price is read (how long, the service fee, pickup or delivery). Everything
// comes from the public menu; a restaurant with no photos gets a quiet band and its initials.
"use client";
import type { PublicMenuResponse } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { Clock01Icon, cx, Icon, InformationCircleIcon, ReceiptDollarIcon, ShoppingBag01Icon } from "@maple/ui";
import { useId, useState, type CSSProperties } from "react";
import { ShopPhoto, shopPhotoSrc } from "../shop-photo/index.ts";
import { initialsOf, waysOf } from "./menuModel.ts";
import { StoreInfo } from "./StoreInfo.tsx";

type Store = PublicMenuResponse["store"];
/** The kit's `rise` entrance, staggered. */
const beat = (i: number) => ({ "--i": i }) as CSSProperties;
const STATES = { OPEN: "open", CLOSED: "closed", CLOSING_SOON: "closing", PAUSED: "paused", NOTHING_AVAILABLE: "nothing" } as const;

function Facts({ store, open }: { readonly store: Store; readonly open: boolean }) {
  const t = useT();
  const locale = useLocale();
  const ways = waysOf(store);
  const prep = open && store.prep_time_minutes > 0;
  if (!prep && store.service_fee_cents === 0 && !ways) return null;
  return (
    <div className="st-facts rise" style={beat(2)}>
      {prep ? <div><Icon icon={Clock01Icon} className="i" /><span><b>{t("store.facts.prep", { minutes: store.prep_time_minutes })}</b><span className="m">{t("store.facts.prepLabel")}</span></span></div> : null}
      {/* S4: the fee is in sight before any price on the menu */}
      {store.service_fee_cents > 0 ? <div><Icon icon={ReceiptDollarIcon} className="i" /><span><b>{formatCents(store.service_fee_cents, locale)}</b><span className="m">{t("store.facts.feeLabel")}</span></span></div> : null}
      {ways ? <div><Icon icon={ShoppingBag01Icon} className="i" /><span><b>{t(`store.ways.${ways}`)}</b><span className="m">{t("store.facts.waysLabel")}</span></span></div> : null}
    </div>
  );
}

export function StoreIntro({ store }: { readonly store: Store }) {
  const t = useT();
  const locale = useLocale();
  const infoId = useId();
  const [info, setInfo] = useState(false);
  const state = STATES[store.ordering];
  const opens = store.opens_at ? formatScheduled(store.opens_at, locale, store.timezone) : null;
  const status = t(`shop.store.${state}`);
  return (
    <header>
      <div className={cx("st-cover rise", !shopPhotoSrc(store.cover_image_url) && "none")}>
        <ShopPhoto src={store.cover_image_url} alt="" width={1200} height={400} sizes="(max-width: 1100px) 100vw, 900px" priority />
      </div>
      <div className="st-logo" aria-hidden="true">
        <span>{initialsOf(store.name)}</span>
        <ShopPhoto src={store.logo_url} alt="" width={80} height={80} />
      </div>
      <div className="st-head rise" style={beat(1)}>
        <div className="st-head-t">
          <h1>{store.name}</h1>
          <p className="st-meta">{store.address ?? `${store.city}, ${store.province}`}</p>
          <p className="st-open">
            <span className={cx("dot", state !== "open" && "off")} />{status}
            {state !== "open" && opens ? <><span className="sep" aria-hidden="true">·</span>{t("store.opens", { time: opens })}</> : null}
          </p>
        </div>
        <div className="st-acts">
          <button type="button" className="btn plate press" aria-expanded={info} aria-controls={info ? infoId : undefined} onClick={() => setInfo((v) => !v)}>
            <Icon icon={InformationCircleIcon} className="i" />{t("store.info.toggle")}
          </button>
        </div>
      </div>
      {info ? <StoreInfo id={infoId} store={store} status={state !== "open" && opens ? `${status} · ${t("store.opens", { time: opens })}` : status} /> : null}
      {state !== "open" ? <p className="st-note"><Icon icon={InformationCircleIcon} className="i" /><span>{t(`shop.store.${state}Note`)}</span></p> : null}
      <Facts store={store} open={state === "open"} />
    </header>
  );
}
