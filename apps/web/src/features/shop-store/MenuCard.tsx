// One dish on the menu: name, price as the restaurant set it, what it is, what the restaurant says about allergens, and
// its photo when it has one. The whole card opens the dish; the round "+" puts it in the order (a dish with choices opens
// its sheet first). A sold-out dish stays listed. "Popular" shows only where the menu's own popular_rank says so.
"use client";
import type { PublicItem } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { cx, Icon, PlusSignIcon, Tick02Icon } from "@maple/ui";
import { ShopPhoto, shopPhotoSrc } from "../shop-photo/index.ts";
import { ItemFacts } from "./ItemFacts.tsx";
import { shownName, startsFrom, type Groups } from "./menuModel.ts";

/** What the "+" of this card is doing: nothing, sending, or just done. */
export type AddState = "idle" | "pending" | "done";

interface Props {
  readonly item: PublicItem;
  readonly groups: Groups;
  /** False when the restaurant is not taking orders: the card still opens, the "+" is not drawn. */
  readonly orderable: boolean;
  /** Another change to the order is on its way. */
  readonly busy: boolean;
  readonly adding: AddState;
  /** Why this dish could not be added just now. */
  readonly problem: string | null;
  readonly onOpen: (item: PublicItem) => void;
  readonly onAdd: (item: PublicItem) => void;
}

function AddButton({ name, busy, adding, onAdd }: { readonly name: string; readonly busy: boolean; readonly adding: AddState; readonly onAdd: () => void }) {
  const t = useT();
  const waits = busy || adding === "pending";
  return (
    <button type="button" className={cx("st-add", adding === "done" && "done")} aria-label={t("store.menu.add", { name })} aria-disabled={waits || undefined} aria-busy={adding === "pending" || undefined}
      onClick={() => { if (!waits) onAdd(); }}>
      {adding === "pending" ? <span className="wb-spin" /> : <Icon key={adding} icon={adding === "done" ? Tick02Icon : PlusSignIcon} className="i" />}
    </button>
  );
}

export function MenuCard({ item, groups, orderable, busy, adding, problem, onOpen, onAdd }: Props) {
  const t = useT();
  const locale = useLocale();
  const price = formatCents(item.price_cents, locale);
  const { name, original } = shownName(item, locale);
  const about = item.description_short ?? item.description;
  const photo = shopPhotoSrc(item.image_url) !== null;
  const soldOut = !item.available && item.unavailable_reason !== "NOT_SERVED_NOW";
  const control = !item.available ? (soldOut ? <span className="st-out-b">{t("shop.store.soldOut")}</span> : null)
    : orderable ? <AddButton name={name} busy={busy} adding={adding} onAdd={() => onAdd(item)} /> : null;
  return (
    <li className={cx("st-it", !item.available && "out")}>
      <div className="st-it-tx">
        <div className="st-it-n">
          <h3><button type="button" className="st-it-hit" onClick={() => onOpen(item)}>{name}</button></h3>
          {item.popular_rank !== undefined ? <span className="wb-tag g">{t("store.menu.popular")}</span> : null}
        </div>
        {original ? <p className="st-it-o">{original}</p> : null}
        <p className="st-it-p">{startsFrom(item, groups) ? t("shop.store.from", { price }) : price}</p>
        {!item.available && !soldOut ? <p className="st-it-st">{t("shop.store.notServedNow")}</p> : null}
        {about ? <p className="st-it-d">{about}</p> : null}
        <div className="st-it-a"><ItemFacts item={item} groups={groups} /></div>
        {problem ? <p className="err" role="alert">{problem}</p> : null}
      </div>
      {photo || control ? (
        <div className={cx("st-it-ph", !photo && "none")}>
          <ShopPhoto src={item.image_url} alt="" width={112} height={112} />
          {control ? <div className="st-it-ctl">{control}</div> : null}
        </div>
      ) : null}
    </li>
  );
}
