// The top of the feed: the strip of food types (clay pictures from /shop/categories) and the filter chips. A food type
// is sent as search words, because the search has no cuisine filter; the chips are the two filters it does have here
// (a price ceiling and dietary tags). Each is a toggle, so a second tap takes it off.
"use client";
import { useT } from "@maple/i18n";
import { ArrowLeft01Icon, ArrowRight01Icon, Icon, Tick02Icon } from "@maple/ui";
import Image from "next/image";
import { useRef, type CSSProperties } from "react";
import { CATEGORIES, categoryImage, DIET_CHIPS, toggleDiet, type CategoryKey, type FeedChips } from "./feedModel.ts";
import { scrollRow } from "./scrollRow.ts";

const STRIP_STEP = 440;

export function CategoryStrip({ active, onPick }: { readonly active: CategoryKey | null; readonly onPick: (key: CategoryKey | null) => void }) {
  const t = useT();
  const strip = useRef<HTMLDivElement>(null);
  return (
    <section className="fd-cats-wrap rise" aria-label={t("feed.cats.label")}>
      <div className="fd-cats" ref={strip}>
        {CATEGORIES.map((c) => {
          const on = active === c.key;
          return (
            <button key={c.key} type="button" className={on ? "fd-cat on" : "fd-cat"} aria-pressed={on} onClick={() => onPick(on ? null : c.key)}>
              <Image src={categoryImage(c.image)} alt="" width={60} height={60} loading="eager" draggable={false} />
              <span>{t(`feed.cat.${c.key}`)}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="rnd plate press" aria-label={t("feed.cats.back")} onClick={() => scrollRow(strip.current, -STRIP_STEP)}><Icon icon={ArrowLeft01Icon} className="i" /></button>
      <button type="button" className="rnd plate press" aria-label={t("feed.cats.forward")} onClick={() => scrollRow(strip.current, STRIP_STEP)}><Icon icon={ArrowRight01Icon} className="i" /></button>
    </section>
  );
}

function Chip({ on, label, onClick }: { readonly on: boolean; readonly label: string; readonly onClick: () => void }) {
  return (
    <button type="button" className={on ? "chip press on" : "chip press"} aria-pressed={on} onClick={onClick}>
      <Icon icon={Tick02Icon} className="i s ck" />{label}
    </button>
  );
}

interface ChipRowProps {
  readonly chips: FeedChips;
  readonly onChange: (next: FeedChips) => void;
  /** Set while a food type, a cuisine or a chip is on: takes them all off. */
  readonly onClear: (() => void) | null;
}

export function ChipRow({ chips, onChange, onClear }: ChipRowProps) {
  const t = useT();
  return (
    <div className="fd-chips rise" style={{ "--i": 1 } as CSSProperties} role="group" aria-label={t("feed.chips.label")}>
      <Chip on={chips.cheap} label={t("feed.chips.price")} onClick={() => onChange({ ...chips, cheap: !chips.cheap })} />
      {DIET_CHIPS.map((d) => <Chip key={d} on={chips.diets.includes(d)} label={t(`menu.dietary.${d}`)} onClick={() => onChange(toggleDiet(chips, d))} />)}
      {onClear ? <button type="button" className="chip press fd-chip-clear" onClick={onClear}>{t("feed.chips.clear")}</button> : null}
    </div>
  );
}
