// Five numbers we stand behind, on a ring that turns. The ring is only a picture: the line under it says each number in words.
"use client";
import { useT } from "@maple/i18n";
import { PreviousIcon, ChevronRightIcon, Icon, PauseIcon, PlayIcon } from "@maple/ui";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Lines } from "../Lines.tsx";
import { NUMBER_CARDS } from "./numberCards.ts";
import type { CardFace } from "./warp/paint.ts";
import type { Ring } from "./warp/ring.ts";

const FAMILY = '"Geist Variable", "Helvetica Neue", Arial, "PingFang SC", "Noto Sans SC", sans-serif';
const KEY = "h-12 rounded-[12px] bg-white hover:bg-[#e2e2e2]";
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Loads the ring shortly before it scrolls into view. `failed`: this browser cannot draw it. */
function useRing(faces: readonly CardFace[], onFront: (n: number) => void) {
  const wrap = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), ring = useRef<Ring | null>(null), [failed, setFailed] = useState(false), [playing, setPlaying] = useState(false);
  useEffect(() => {
    const box = wrap.current, sheet = canvas.current;
    if (!box || !sheet) return undefined;
    let gone = false;
    const near = new IntersectionObserver((seen) => {
      if (!seen.some((x) => x.isIntersecting)) return;
      near.disconnect();
      void import("./warp/ring.ts").then(({ mountRing }) => {
        if (gone) return;
        ring.current = mountRing(box, sheet, { cards: faces, ground: "#f4f4f4", family: FAMILY, still, onFront, onLost: () => { ring.current?.end(); ring.current = null; setFailed(true); } });
        setFailed(!ring.current);
        if (ring.current && !still()) { ring.current.play(true); setPlaying(true); }
      });
    }, { rootMargin: "600px" });
    near.observe(box);
    return () => { gone = true; near.disconnect(); ring.current?.end(); ring.current = null; };
  }, [faces, onFront]);
  return { wrap, canvas, failed, playing, turn: (by: number) => { ring.current?.turn(by); }, toggle: () => { ring.current?.play(!playing); setPlaying(!playing); } };
}

export function Numbers() {
  const t = useT(), [front, setFront] = useState(0);
  const faces = useMemo(() => NUMBER_CARDS.map((c): CardFace => ({ ...c, title: t(`landing.numbers.${c.key}.title`), foot: t(`landing.numbers.${c.key}.foot`), mark: c.key === "commission" || c.key === "languages" ? t(`landing.numbers.${c.key}.mark`) : "" })), [t]);
  const { wrap, canvas, failed, playing, turn, toggle } = useRing(faces, setFront), card = NUMBER_CARDS[front] ?? NUMBER_CARDS[0];
  const keys = (e: KeyboardEvent) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); turn(e.key === "ArrowRight" ? 1 : -1); } };
  if (!card) return null;
  return (
    <section id="numbers" className="overflow-hidden bg-mist pt-[clamp(72px,6.8cqi,98px)] pb-[clamp(48px,4.4cqi,64px)]">
      <div className="lp-wrap lp-pad flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
        <h2 className="lp-title"><Lines text={t("landing.numbers.title")} /></h2>
        {failed ? null : (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => { turn(-1); }} aria-label={t("landing.numbers.previous")} className={`${KEY} grid w-12 place-items-center`}><Icon icon={PreviousIcon} size={22} strokeWidth={1.5} /></button>
            <button type="button" onClick={() => { turn(1); }} aria-label={t("landing.numbers.next")} className={`${KEY} grid w-12 place-items-center`}><Icon icon={ChevronRightIcon} size={22} strokeWidth={1.5} /></button>
            <button type="button" onClick={toggle} className={`${KEY} flex items-center gap-2 px-4 text-[16px] font-medium`}><Icon icon={playing ? PauseIcon : PlayIcon} size={20} strokeWidth={1.5} className="flex-none" />{t(playing ? "landing.numbers.pause" : "landing.numbers.play")}</button>
          </div>
        )}
      </div>
      {failed ? null : <div ref={wrap} data-m="ring" className="warp relative h-[clamp(440px,61.5cqi,930px)] cursor-grab touch-pan-y select-none" role="region" aria-roledescription="carousel" aria-label={t("landing.numbers.region")} tabIndex={0} onKeyDown={keys}><canvas ref={canvas} aria-hidden className="absolute inset-0 block size-full" /></div>}
      {failed ? null : <p aria-live={playing ? "off" : "polite"} className="px-5 text-center text-[clamp(18px,1.5cqi,21px)] font-medium tracking-[-0.015em]">{t(`landing.numbers.${card.key}.say`)}</p>}
      <ul className={failed ? "lp-wrap lp-pad mt-10 grid gap-3 text-[22px] font-medium" : "sr-only"}>{NUMBER_CARDS.map((c) => <li key={c.key}>{t(`landing.numbers.${c.key}.say`)}</li>)}</ul>
    </section>
  );
}
