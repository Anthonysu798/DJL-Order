// A craving, and the dish it finds. After the "Dish Orbit Carousel" the owner picked on 21st.dev, rebuilt with our own plates.
"use client";
import { useT } from "@maple/i18n";
import { PreviousIcon, ChevronRightIcon, cn, CopyIcon, Icon } from "@maple/ui";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Lines } from "../Lines.tsx";
import { PLATES } from "../photos/index.ts";
import { DishCard } from "./DishCard.tsx";
import { DISHES } from "./dishes.ts";
import { useDishHold } from "./useDishHold.ts";
import "../styles/dishes.css";

const ARROW = "grid size-12 flex-none place-items-center rounded-[12px] bg-white hover:bg-[#e2e2e2]";
interface Table { readonly now: number; readonly left: number; readonly turn: 1 | -1 }

/** Which dish is on the table, which one is leaving, and which way round they go. */
function useTable() {
  const [table, setTable] = useState<Table>({ now: 0, left: -1, turn: 1 });
  const serve = useCallback((n: number, turn?: 1 | -1) => { setTable((was) => { const to = (n + 4) % 4; return to === was.now ? was : { now: to, left: was.now, turn: turn ?? ((to - was.now + 4) % 4 <= 2 ? 1 : -1) }; }); }, []);
  const way = table.turn > 0 ? "fwd" : "back";
  const stateOf = (n: number) => (n === table.now ? cn("on", table.left >= 0 && way) : n === table.left ? `go${way}` : "");
  return { now: table.now, serve, stateOf };
}

function CopyAsk({ text }: { readonly text: string }) {
  const t = useT(), [copied, setCopied] = useState(false), unsay = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => { clearTimeout(unsay.current); }, []);
  const copy = () => { void navigator.clipboard.writeText(text).then(() => { setCopied(true); clearTimeout(unsay.current); unsay.current = setTimeout(() => { setCopied(false); }, 1800); }, () => undefined); };
  return <button type="button" onClick={copy} className="flex min-h-13 items-center gap-2.5 rounded-[10px] bg-white px-5 text-[17px] font-medium hover:bg-[#e2e2e2]"><Icon icon={CopyIcon} size={20} strokeWidth={1.5} className="flex-none" /><span aria-live="polite">{t(copied ? "landing.dishes.copied" : "landing.dishes.copy")}</span></button>;
}

type Pick = (n: number, turn?: 1 | -1) => void;
function Plates({ now, stateOf, pick }: { readonly now: number; readonly stateOf: (n: number) => string; readonly pick: Pick }) {
  const t = useT(), from = useRef<readonly [number, number] | null>(null);
  const up = (e: PointerEvent) => {
    const start = from.current;
    from.current = null;
    if (!start) return;
    const dx = e.clientX - start[0];
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - start[1]) * 1.4) pick(now + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  };
  return (
    <div className="ds-plates" onPointerDown={(e) => { from.current = [e.clientX, e.clientY]; }} onPointerUp={up}>
      {DISHES.map((d, n) => <div key={d.key} className={cn("ds-orbit", stateOf(n))} aria-hidden={n !== now}><img src={PLATES[d.key].src} width={720} height={720} loading="lazy" decoding="async" draggable={false} alt={t("landing.dishes.fromAbove", { dish: t(`landing.dishes.${d.key}.name`) })} className="size-full [filter:drop-shadow(0_22px_26px_rgb(0_0_0/.24))_drop-shadow(0_4px_6px_rgb(0_0_0/.16))]" /></div>)}
    </div>
  );
}

function Picker({ now, pick }: { readonly now: number; readonly pick: Pick }) {
  const t = useT();
  return (
    <div className="ds-strip">
      <button type="button" onClick={() => { pick(now - 1, -1); }} aria-label={t("landing.dishes.previous")} className={ARROW}><Icon icon={PreviousIcon} size={22} strokeWidth={1.5} /></button>
      <div className="ds-thumbs">
        {DISHES.map((d, n) => (
          <button key={d.key} type="button" onClick={() => { pick(n); }} aria-pressed={n === now} className={cn("ds-th flex min-w-0 flex-1 flex-col items-center gap-[calc(7*var(--u))] rounded-[calc(16*var(--u))] px-[calc(4*var(--u))] py-[calc(9*var(--u))] text-center text-[calc(12*var(--u))] leading-[1.25] font-medium", n === now && "bg-white")}>
            <img src={PLATES[d.key].src} width={720} height={720} loading="lazy" decoding="async" alt="" draggable={false} className="size-[calc(62*var(--u))] [filter:drop-shadow(0_5px_7px_rgb(0_0_0/.2))]" /><span>{t(`landing.dishes.${d.key}.thin`)}<br />{t(`landing.dishes.${d.key}.heavy`)}</span>
          </button>
        ))}
      </div>
      <button type="button" onClick={() => { pick(now + 1, 1); }} aria-label={t("landing.dishes.next")} className={ARROW}><Icon icon={ChevronRightIcon} size={22} strokeWidth={1.5} /></button>
    </div>
  );
}

function Dots({ now, pick }: { readonly now: number; readonly pick: Pick }) {
  const t = useT();
  return <div className="ds-pager">{DISHES.map((d, n) => <button key={d.key} type="button" onClick={() => { pick(n); }} aria-label={t(`landing.dishes.${d.key}.name`)} aria-pressed={n === now} className={cn("grid w-11 place-items-center", n === now ? "h-12" : "h-7")}><span className={cn("ds-dot w-1 rounded-[4px] bg-coal", n === now ? "h-6.5" : "h-1 opacity-40")} /></button>)}</div>;
}

export function Dishes() {
  const t = useT(), { now, serve, stateOf } = useTable();
  const outer = useRef<HTMLDivElement>(null), section = useRef<HTMLElement>(null), inner = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const jump = useDishHold({ outer, section, stage, inner }, now, serve), dish = DISHES[now] ?? DISHES[0];
  const pick: Pick = (n, turn) => { if (!jump((n + 4) % 4)) serve(n, turn); };
  const keys = (e: KeyboardEvent) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const d = e.key === "ArrowRight" ? 1 : -1; pick(now + d, d); } };
  return (
    <div ref={outer} className="bg-mist">
      <section ref={section} id="dishes" className="lp-pad overflow-hidden bg-mist pt-[clamp(72px,6.6cqi,96px)] pb-[clamp(40px,4cqi,56px)]">
        <div ref={inner} className="ds mx-auto max-w-[1264px]">
          <div className="relative z-2 flex flex-wrap items-end justify-between gap-x-12 gap-y-4"><h2 className="lp-title"><Lines text={t("landing.dishes.title")} /></h2><p data-m="aside" className="w-[min(400px,100%)] text-[18px] leading-[1.5] text-graphite">{t("landing.dishes.lead")}</p></div>
          <div ref={stage} className="ds-stage" role="region" aria-roledescription="carousel" aria-label={t("landing.dishes.region")} tabIndex={0} onKeyDown={keys}>
            <svg className="ds-arc" viewBox="0 0 960 520" aria-hidden><path className="ds-band" d={dish.band} style={{ fill: dish.tint }} /></svg>
            <Dots now={now} pick={pick} />
            <Plates now={now} stateOf={stateOf} pick={pick} />
            <div className="ds-heads" aria-live="polite">
              {DISHES.map((d, n) => (
                <div key={d.key} className={cn("ds-head", stateOf(n))} aria-hidden={n !== now}>
                  <p className="ds-eye font-medium">“{t(`landing.dishes.${d.key}.ask`)}”</p>
                  <h3><span className="ds-t1" style={{ fontSize: `calc(${d.thin}*var(--u))` }}>{t(`landing.dishes.${d.key}.thin`)}</span> <span className="ds-t2" style={{ fontSize: `calc(${d.heavy}*var(--u))` }}>{t(`landing.dishes.${d.key}.heavy`)}</span></h3>
                </div>
              ))}
            </div>
            <div className="ds-acts"><a href="#try" className="flex min-h-13 items-center rounded-[10px] bg-coal px-5.5 text-[17px] font-medium text-white hover:bg-seam">{t("landing.try")}</a><CopyAsk key={dish.key} text={t(`landing.dishes.${dish.key}.ask`)} /></div>
            <DishCard stateOf={stateOf} now={now} />
            <Picker now={now} pick={pick} />
          </div>
        </div>
      </section>
    </div>
  );
}
