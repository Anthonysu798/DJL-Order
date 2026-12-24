// On a wide screen the section stays put while the page scrolls through its four dishes. CSS sticky does the holding, so it never
// jitters; ScrollTrigger only says which dish the page has reached. Phones swipe instead.
"use client";
import { useCallback, useEffect, useRef, type RefObject } from "react";
import { loadGsap, MOTION_OK } from "../motion/loadGsap.ts";

const NAV = 73;
/** Screens of scrolling the four dishes take together. */
const LENGTH = 2.4;
interface Parts { readonly outer: RefObject<HTMLDivElement | null>; readonly section: RefObject<HTMLElement | null>; readonly stage: RefObject<HTMLDivElement | null>; readonly inner: RefObject<HTMLDivElement | null> }

/** Makes room for the scrolling and centres what fits under the navigation. Returns the extra height, 0 when it does not fit. */
function layOut(outer: HTMLElement, section: HTMLElement, stage: HTMLElement, inner: HTMLElement): number {
  outer.style.height = ""; section.style.position = ""; section.style.top = "";
  const box = section.getBoundingClientRect(), room = window.innerHeight - NAV, whole = inner.offsetHeight, all = whole <= room, shown = all ? inner : stage;
  if (stage.offsetHeight > room) return 0;
  const head = shown.getBoundingClientRect().top - box.top, far = Math.round(window.innerHeight * LENGTH);
  outer.style.height = `${Math.round(box.height) + far}px`;
  section.style.position = "sticky";
  section.style.top = `${Math.round(NAV + (room - shown.offsetHeight) / 2 - head)}px`;
  return far;
}

/** Returns `jump`: picking a dish by hand moves the page to that dish's stretch, so scrolling on carries straight on from it. */
export function useDishHold(parts: Parts, dish: number, serve: (n: number, turn: 1 | -1) => void): (n: number) => boolean {
  const now = useRef(dish), show = useRef(serve), span = useRef<{ readonly from: number; readonly far: number } | null>(null);
  useEffect(() => { now.current = dish; show.current = serve; });
  const { outer, section, stage, inner } = parts;
  useEffect(() => {
    let undo: (() => void) | undefined, left = false;
    void loadGsap().then(({ gsap, ScrollTrigger }) => {
      if (left) return;
      const mm = gsap.matchMedia();
      mm.add(`(min-width: 861px) and ${MOTION_OK}`, () => {
        const [o, s, st, i] = [outer.current, section.current, stage.current, inner.current];
        if (!o || !s || !st || !i) return undefined;
        let far = layOut(o, s, st, i);
        const place = () => { far = layOut(o, s, st, i); };
        const trigger = ScrollTrigger.create({
          trigger: o, start: () => `top ${s.style.top || "0px"}`, end: () => `+=${Math.max(far, 1)}`, onRefreshInit: place, onRefresh: (me) => { span.current = far ? { from: me.start, far } : null; },
          onUpdate: (me) => { if (!far) return; const n = Math.min(3, Math.floor(me.progress * 4)); if (n !== now.current) show.current(n, me.direction < 0 ? -1 : 1); },
        });
        ScrollTrigger.refresh();
        return () => { trigger.kill(); span.current = null; o.style.height = ""; s.style.position = ""; s.style.top = ""; };
      });
      undo = () => { mm.revert(); };
    });
    return () => { left = true; undo?.(); };
  }, [outer, section, stage, inner]);
  return useCallback((n: number) => {
    const at = span.current;
    if (!at || window.scrollY < at.from || window.scrollY > at.from + at.far) return false;
    window.scrollTo({ top: at.from + ((n + 0.5) / 4) * at.far, behavior: "instant" });
    return true;
  }, []);
}
