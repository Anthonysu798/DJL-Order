// The ring itself: turning by itself, by hand, by drag. It draws only while it moves and is on screen.
import { rgb } from "./colour.ts";
import { paintCard, type CardFace } from "./paint.ts";
import { glowOf, poseAt, spinIn, TURN_FRAMES } from "./pose.ts";
import { openSurface, type Surface } from "./surface.ts";

export interface RingOptions { readonly cards: readonly CardFace[]; readonly ground: string; readonly family: string; readonly still: () => boolean; readonly onFront: (n: number) => void; readonly onLost: () => void }
export interface Ring { readonly turn: (by: number) => void; readonly play: (on: boolean) => void; readonly end: () => void }
const EVERY = 3.6667, STEP = 2, DRIFT = 0.06511, SLOTS = 4;
type Mode = "rest" | "turn" | "drag" | "spring" | "fade";
const seconds = () => performance.now() / 1000;
const wrapped = (a: number, n: number) => ((a % n) + n) % n;

/** The state of the ring and its motion, without any drawing. */
class Turning {
  p = 0; from = 0; to = 0; started = 0; frames = TURN_FRAMES; v = 0; mode: Mode = "rest"; next = Infinity; last = 0; fadeFrom = 0; dragX = 0; dragP = 0; moved = false;
  /** Moves on to now. Returns how much of the previous position still shows (only while fading). */
  at(now: number): number {
    if (this.mode === "turn") {
      const f = (now - this.started) * 30;
      this.p = this.from + (this.to - this.from) * spinIn(f, this.frames);
      if (f >= this.frames) this.mode = "rest";
    } else if (this.mode === "spring") {
      const dt = Math.min(0.034, Math.max(0, now - this.last)) / 4;
      this.last = now;
      for (let i = 0; i < 4; i++) { this.v += (-60 * (this.p - this.to) - 13 * this.v) * dt; this.p += this.v * dt; }
      if (Math.abs(this.p - this.to) < 4e-4 && Math.abs(this.v) < 3e-3) { this.p = this.to; this.v = 0; this.mode = "rest"; }
    } else if (this.mode === "fade") {
      const m = Math.min(1, (now - this.started) / 0.45);
      if (m >= 1) this.mode = "rest";
      return 1 - m * m * (3 - 2 * m);
    }
    return 0;
  }
}

/** Draws the ring at a position; repaints the cards when their size on screen changes. */
function painter(wrap: HTMLElement, canvas: HTMLCanvasElement, surface: Surface, o: RingOptions) {
  const count = o.cards.length, colours = o.cards.map((c) => rgb(c.glow).map((x) => x / 255)), ground = rgb(o.ground);
  const poses = new Float32Array(32), glows = new Float32Array(24), shapes = new Float32Array(24);
  let unit = 1, painted = 0;
  const fill = (p: number, first: number) => {
    const near = o.cards.map((_, c) => ({ c, q: wrapped(c - p + count / 2, count) - count / 2 })).sort((a, b) => Math.abs(a.q) - Math.abs(b.q)).slice(0, SLOTS);
    near.forEach(({ c, q }, i) => {
      const far = Math.abs(q) > 2.05, pose = far ? ([0, 0, 0] as const) : poseAt(q), slot = first + i;
      poses.set([...pose, far ? -1 : c], slot * 4); glows.set(colours[c] ?? [1, 1, 1], slot * 3); shapes.set(far ? [0, 1, 0] : glowOf(pose), slot * 3);
    });
  };
  return {
    fit(again = false) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(wrap.clientWidth * dpr), h = Math.round(wrap.clientHeight * dpr);
      if (!w || !h) return;
      canvas.width = w; canvas.height = h; unit = Math.min(w / 720, h / 440);
      const width = Math.min(768, Math.max(256, Math.round(256 * unit * 1.25)));
      if (width !== painted || again) { surface.upload(o.cards.map((c) => paintCard(c, width, o.family))); painted = width; }
    },
    draw(p: number, mix: number, before: number) { fill(p, 0); if (mix > 0) fill(before, SLOTS); surface.draw({ poses, glows, shapes, unit, mix, ground }); },
  };
}

export function mountRing(wrap: HTMLElement, canvas: HTMLCanvasElement, o: RingOptions): Ring | null {
  const surface = openSurface(canvas);
  if (!surface) return null;
  const s = new Turning(), paint = painter(wrap, canvas, surface, o), undo = new AbortController();
  let front = 0, frame = 0, seen = false, playing = false;
  const draw = () => { const mix = s.at(seconds()); paint.draw(s.p, mix, s.fadeFrom); };
  const loop = () => {
    frame = 0;
    if (!seen || undo.signal.aborted) return;
    if (playing && s.mode === "rest" && seconds() >= s.next) turn(STEP, true);
    draw();
    if (s.mode !== "rest" || playing) kick();
  };
  const kick = () => { if (!frame && seen && !undo.signal.aborted) frame = requestAnimationFrame(loop); };
  const show = (by: number) => { front += by; o.onFront(wrapped(front, o.cards.length)); };
  function turn(by: number, alone = false) {
    const now = seconds();
    show(by); s.started = now; s.next = now + EVERY;
    if (o.still()) { s.fadeFrom = s.p; s.p = Math.round(s.p) + by; s.mode = "fade"; } else { s.to = Math.round(s.p - DRIFT) + by + DRIFT; s.from = s.p; s.frames = alone ? EVERY * 30 : TURN_FRAMES; s.mode = "turn"; }
    kick();
  }
  // The graphics chip was reset or taken away: the page shows the numbers as a list instead of an empty box.
  canvas.addEventListener("webglcontextlost", o.onLost, { signal: undo.signal });
  const scale = () => Math.min(wrap.clientWidth / 720, wrap.clientHeight / 440);
  const on = <K extends keyof HTMLElementEventMap>(name: K, fn: (e: HTMLElementEventMap[K]) => void) => { wrap.addEventListener(name, fn, { signal: undo.signal }); };
  on("pointerdown", (e) => { if (e.button > 0) return; wrap.setPointerCapture(e.pointerId); Object.assign(s, { mode: "drag", dragX: e.clientX, dragP: s.p, v: 0, moved: false, last: seconds() }); });
  on("pointermove", (e) => {
    if (s.mode !== "drag") return;
    const now = seconds(), p = s.dragP - (e.clientX - s.dragX) / (scale() * 300);
    s.v = 0.6 * s.v + (0.4 * (p - s.p)) / Math.max(1 / 240, now - s.last); s.p = p; s.last = now; s.moved ||= Math.abs(e.clientX - s.dragX) > 5; draw();
  });
  const release = (e: PointerEvent) => {
    if (s.mode !== "drag") return;
    const now = seconds();
    s.next = now + EVERY;
    if (!s.moved) { s.mode = "rest"; const box = wrap.getBoundingClientRect(), side = (e.clientX - box.left - box.width / 2) / scale(); if (Math.abs(side) > 168) turn(side > 0 ? 1 : -1); return; }
    if (now - s.last > 0.08) s.v = 0;
    const target = Math.round(s.p + s.v * 0.16), by = target - Math.round(s.dragP - DRIFT);
    s.to = target; s.mode = "spring"; s.last = now; if (by) show(by); kick();
  };
  on("pointerup", release); on("pointercancel", release);
  const sized = new ResizeObserver(() => { paint.fit(); draw(); });
  sized.observe(wrap);
  const watched = new IntersectionObserver((x) => { seen = x.some((e) => e.isIntersecting); s.last = seconds(); s.next = seconds() + EVERY * 0.5; kick(); });
  watched.observe(wrap);
  void Promise.all([document.fonts.load(`300 40px ${o.family}`), document.fonts.load(`400 10px ${o.family}`)]).then(() => { if (!undo.signal.aborted) { paint.fit(true); draw(); } }, () => undefined);
  return { turn, play(v) { playing = v; s.next = seconds() + 0.4; kick(); }, end() { undo.abort(); cancelAnimationFrame(frame); sized.disconnect(); watched.disconnect(); surface.free(); } };
}
