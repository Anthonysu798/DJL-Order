// What moves as the page scrolls. Elements are found by data-m, so markup says what moves and this file says how.
// Everything is in place without it: no scene ever hides something it does not also bring back.
import { MOTION_OK, type Motion } from "./loadGsap.ts";

const NONE = "none", OUT = "power3.out", CLEAN = "transform,opacity,visibility";
type Vars = gsap.TweenVars;
interface Stage extends Motion { readonly root: HTMLElement; readonly wide: boolean }
const one = (root: HTMLElement, name: string) => root.querySelector<HTMLElement>(`[data-m="${name}"]`);
const all = (root: HTMLElement, name: string) => [...root.querySelectorAll<HTMLElement>(`[data-m="${name}"]`)];
const once = (trigger: Element, start = "top 84%") => ({ trigger, start, once: true });
const scrub = (trigger: Element, start: string, end: string, by: number | true = 0.6) => ({ trigger, start, end, scrub: by });

/** Things that arrive together rise together. */
function rise({ gsap }: Motion, els: readonly Element[], trigger: Element, vars: Vars = {}) {
  gsap.from(els, { y: 36, autoAlpha: 0, duration: 0.9, ease: OUT, stagger: 0.08, clearProps: CLEAN, scrollTrigger: once(trigger, "top 86%"), ...vars });
}

/** The kitchen drifts back; the words leave first. */
function opening({ gsap, root, wide }: Stage) {
  const [photo, words, strip, top] = [one(root, "photo"), one(root, "words"), one(root, "strip"), root.querySelector("#top")];
  if (!photo || !words || !strip || !top) return;
  gsap.timeline({ defaults: { ease: NONE }, scrollTrigger: scrub(top, "top top", "bottom top", true) })
    .to(photo, { yPercent: 12, scale: 1.1 }, 0).to(words, { y: wide ? 130 : 70, autoAlpha: 0 }, 0).to(strip, { y: wide ? 60 : 30 }, 0);
}

/** Each line of a title comes up from behind its own edge. Afterwards the title is plain text again. */
function titles({ gsap, SplitText, root }: Stage, undo: (() => void)[]) {
  for (const title of root.querySelectorAll<HTMLElement>("h2:not(.sr-only)")) {
    const split = SplitText.create(title, { type: "lines", mask: "lines", linesClass: "ln" });
    gsap.from(split.lines, { yPercent: 112, duration: 1.05, ease: "power4.out", stagger: 0.09, scrollTrigger: once(title, "top 88%"), onComplete: () => { split.revert(); } });
    undo.push(() => { split.revert(); });
  }
}

/** The monthly sum counts up once, then is again what React wrote. */
function counting({ gsap, root }: Stage, undo: (() => void)[]) {
  const sum = one(root, "sum"), text = sum?.firstChild;
  if (!sum || !(text instanceof Text)) return;
  const last = text.data, digits = /\d[\d\s.,\u00a0\u202f]*\d|\d/.exec(last);
  if (!digits) return;
  const goal = parseInt(digits[0].replace(/\D/g, ""), 10), show = new Intl.NumberFormat(document.documentElement.lang), at = { v: 0 };
  let done = false;
  // Somebody who moves a slider meanwhile sees their own sum, not ours.
  let wrote = last;
  const write = (value: string) => { if (text.data === wrote) { text.data = value; wrote = value; } };
  const finish = () => { if (!done) { done = true; write(last); } };
  gsap.to(at, { v: goal, duration: 1.5, ease: "power2.out", scrollTrigger: once(sum), onUpdate: () => { if (!done) write(last.replace(digits[0], show.format(Math.round(at.v)))); }, onComplete: finish });
  undo.push(finish);
}

/** The two screens tip up to face you; the yellow stage and the bench photo open; the last section fills the page. */
function openings({ gsap, root, wide }: Stage) {
  const rig = one(root, "rig"), stage = one(root, "stage"), unit = one(root, "unit"), bench = one(root, "bench"), ring = one(root, "ring"), plating = one(root, "plating"), paid = root.querySelector("#paid"), close = root.querySelector("#add");
  if (rig) gsap.fromTo(rig, { rotateX: wide ? 16 : 0, y: wide ? 110 : 60, scale: wide ? 0.93 : 0.97, transformPerspective: 1500, transformOrigin: "50% 0%" }, { rotateX: 0, y: 0, scale: 1, ease: NONE, scrollTrigger: scrub(rig, "top 96%", wide ? "top 22%" : "top 45%") });
  if (stage) gsap.fromTo(stage, { clipPath: "inset(14% 12% 14% 12% round 56px)" }, { clipPath: "inset(0% 0% 0% 0% round 24px)", ease: NONE, scrollTrigger: scrub(stage, "top 92%", "top 34%") });
  if (stage && unit) gsap.from(unit, { y: 140, ease: NONE, scrollTrigger: scrub(stage, "top 92%", "top 20%") });
  if (ring) gsap.from(ring, { scale: 0.86, autoAlpha: 0.2, ease: NONE, scrollTrigger: scrub(ring, "top 98%", "top 40%") });
  if (plating && paid) gsap.fromTo(plating, { scale: 1.2, yPercent: -7 }, { scale: 1.02, yPercent: 5, ease: NONE, scrollTrigger: scrub(paid, "top bottom", "bottom top", true) });
  if (bench) gsap.fromTo(bench, { clipPath: "inset(20% 16% 20% 16% round 40px)", scale: 1.08 }, { clipPath: "inset(0% 0% 0% 0% round 24px)", scale: 1, ease: NONE, scrollTrigger: scrub(bench, "top 94%", "top 36%") });
  const side = wide ? 5 : 3;
  if (close) gsap.fromTo(close, { clipPath: `inset(0% ${side}% 0% ${side}% round 48px 48px 0px 0px)` }, { clipPath: "inset(0% 0% 0% 0% round 0px 0px 0px 0px)", ease: NONE, scrollTrigger: scrub(close, "top 98%", "top 52%") });
}

/** Lists, grids and the two offers. */
function groups(stage: Stage) {
  const { gsap, root, wide } = stage;
  for (const aside of all(root, "aside")) rise(stage, [aside], aside, { delay: 0.15, scrollTrigger: once(aside, "top 92%") });
  for (const flow of all(root, "flow")) gsap.from(flow.children, { autoAlpha: 0, duration: 0.6, ease: "power1.out", stagger: 0.09, clearProps: "opacity,visibility", scrollTrigger: once(flow, "top 80%") });
  for (const name of ["moments", "extras", "cells", "ways", "sums", "steps", "answers"]) { const box = one(root, name); if (box) rise(stage, [...box.children], box, name === "answers" ? { stagger: 0.05 } : {}); }
  const cells = one(root, "cells");
  if (cells) gsap.from(root.querySelectorAll(".cross"), { scale: 0, rotate: 90, duration: 0.8, ease: "back.out(2)", stagger: 0.12, delay: 0.5, clearProps: "transform", scrollTrigger: once(cells, "top 80%") });
  all(root, "side").forEach((el, n) => { gsap.from(el, { x: wide ? (n ? 90 : -90) : 0, y: wide ? 0 : 36, autoAlpha: 0, duration: 1.1, ease: OUT, clearProps: CLEAN, scrollTrigger: once(el) }); });
}

/** Sets every scene. Returns what puts the page back as it was. */
export function setScenes(motion: Motion, root: HTMLElement): () => void {
  const mm = motion.gsap.matchMedia();
  mm.add({ wide: `(min-width: 861px) and ${MOTION_OK}`, slim: `(max-width: 860px) and ${MOTION_OK}` }, (context) => {
    const stage: Stage = { ...motion, root, wide: context.conditions?.["wide"] === true }, undo: (() => void)[] = [];
    opening(stage); titles(stage, undo); openings(stage); groups(stage); counting(stage, undo);
    motion.ScrollTrigger.refresh();
    return () => { undo.forEach((f) => { f(); }); };
  });
  // When the page itself grows or shrinks (an answer opens, the ring falls back to a list), every start below it moves too.
  let known = root.offsetHeight, wait: ReturnType<typeof setTimeout> | undefined;
  const sized = new ResizeObserver(() => {
    clearTimeout(wait);
    wait = setTimeout(() => { if (Math.abs(root.offsetHeight - known) < 2) return; motion.ScrollTrigger.refresh(); known = root.offsetHeight; }, 250);
  });
  sized.observe(root);
  return () => { sized.disconnect(); clearTimeout(wait); mm.revert(); };
}
