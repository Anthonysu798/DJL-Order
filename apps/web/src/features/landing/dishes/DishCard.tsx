// The price card: who cooks it, when it is ready, and what is inside.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { useState } from "react";
import { DISHES, type Dish } from "./dishes.ts";

const u = (n: number) => `calc(${n}*var(--u))`;
/** "$17.50" with the cents set small. Languages that write the sign last keep it large. */
function Price({ cents }: { readonly cents: number }) {
  const locale = useLocale(), text = formatCents(cents, locale), cut = /[.,]\d\d/.exec(text);
  if (!cut) return <>{text}</>;
  const small = "text-[calc(18*var(--u))] align-[calc(12*var(--u))] tracking-[-0.02em]";
  return <><span className="sr-only">{text}</span><span aria-hidden>{text.slice(0, cut.index)}<span className={small}>{cut[0].slice(1)}{text.slice(cut.index + 3)}</span></span></>;
}

function Body({ dish, state, hidden, inside }: { readonly dish: Dish; readonly state: string; readonly hidden: boolean; readonly inside: boolean }) {
  const t = useT();
  return (
    <div className={cn("ds-body", state)} aria-hidden={hidden}>
      <div className="relative h-[calc(62*var(--u))]">
        <span aria-hidden className="absolute top-0 left-0 h-[calc(62*var(--u))] w-[calc(46*var(--u))] rounded-[calc(11*var(--u))]" style={{ background: dish.tint }} />
        <span className="absolute top-[calc(8*var(--u))] left-[calc(11*var(--u))] text-[calc(38*var(--u))] leading-none font-semibold tracking-[-0.045em] whitespace-nowrap"><Price cents={dish.cents} /></span>
      </div>
      <div><div className="text-[calc(17*var(--u))] leading-[1.25] font-semibold tracking-[-0.015em]">{dish.restaurant}</div><div className="pt-[calc(3*var(--u))] text-[calc(12*var(--u))] text-graphite">{t("landing.dishes.ready", { minutes: dish.minutes })}</div></div>
      {inside ? (
        <ul className="flex min-h-[calc(76*var(--u))] flex-wrap content-start gap-[calc(5*var(--u))]">{t(`landing.dishes.${dish.key}.inside`).split(", ").map((x) => <li key={x} className="rounded-[calc(7*var(--u))] bg-fog px-[calc(8*var(--u))] py-[calc(4*var(--u))] text-[calc(12*var(--u))] leading-[1.3]">{x}</li>)}</ul>
      ) : <p className="min-h-[calc(76*var(--u))] text-[calc(13*var(--u))] leading-[1.45]">{t(`landing.dishes.${dish.key}.about`)}</p>}
    </div>
  );
}

export function DishCard({ stateOf, now }: { readonly stateOf: (n: number) => string; readonly now: number }) {
  const t = useT(), [inside, setInside] = useState(false);
  const tab = (on: boolean) => cn("min-h-11 underline-offset-4 hover:underline", on ? "text-coal" : "text-[#6b6b6b]");
  return (
    <div className="ds-card">
      <div role="group" aria-label={t("landing.dishes.details")} className="flex font-medium" style={{ gap: u(18), fontSize: u(13) }}>
        <button type="button" onClick={() => { setInside(false); }} aria-pressed={!inside} className={tab(!inside)}>{t("landing.dishes.overview")}</button>
        <button type="button" onClick={() => { setInside(true); }} aria-pressed={inside} className={tab(inside)}>{t("landing.dishes.inside")}</button>
      </div>
      <div className="grid">{DISHES.map((d, n) => <Body key={d.key} dish={d} state={stateOf(n)} hidden={n !== now} inside={inside} />)}</div>
      <div className="border-t border-hairline leading-[1.4] text-graphite" style={{ paddingTop: u(12), fontSize: u(12) }}>{t("landing.dishes.price")}</div>
    </div>
  );
}
