// A light that follows the pointer behind the dashboard's cards, in three layers that move at different speeds, so the
// page reads as having depth: a wide white glow that lags, a yellow glow under the pointer, and a dot grid that shows
// only inside the light and drifts the other way. Drawn with transforms on its own layers, at most once per frame, and
// not at all on touch screens or when the person asked for less motion (docs/DESIGN.md).
"use client";
import { useEffect, useRef } from "react";

/** How far each layer follows the pointer from the middle of the window: 1 is with it, 0 stays put, below 0 goes against. */
const FAR = 0.35;
const GRID = -0.03;
/** The share of the remaining way covered each frame: the glow trails the pointer and settles. */
const EASE = 0.14;

export function GroundLight() {
  const root = useRef<HTMLDivElement>(null);
  const near = useRef<HTMLDivElement>(null);
  const far = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!window.matchMedia?.("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    let frame = 0;
    let to = { x: window.innerWidth * 0.7, y: window.innerHeight * 0.25 };
    const at = { ...to };
    const paint = () => {
      at.x += (to.x - at.x) * EASE;
      at.y += (to.y - at.y) * EASE;
      const mid = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      const drift = { x: (at.x - mid.x) * GRID, y: (at.y - mid.y) * GRID };
      near.current?.style.setProperty("transform", `translate3d(${at.x}px, ${at.y}px, 0)`);
      far.current?.style.setProperty("transform", `translate3d(${mid.x + (at.x - mid.x) * FAR}px, ${mid.y + (at.y - mid.y) * FAR}px, 0)`);
      grid.current?.style.setProperty("transform", `translate3d(${drift.x}px, ${drift.y}px, 0)`);
      grid.current?.style.setProperty("--lx", `${at.x - drift.x}px`);
      grid.current?.style.setProperty("--ly", `${at.y - drift.y}px`);
      frame = Math.abs(to.x - at.x) + Math.abs(to.y - at.y) > 0.5 ? requestAnimationFrame(paint) : 0;
    };
    const move = (e: PointerEvent) => {
      to = { x: e.clientX, y: e.clientY };
      root.current?.setAttribute("data-on", "");
      if (!frame) frame = requestAnimationFrame(paint);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); cancelAnimationFrame(frame); };
  }, []);

  return (
    <div ref={root} aria-hidden className="m-light">
      <div ref={far} className="m-light-far" />
      <div ref={grid} className="m-light-grid" />
      <div ref={near} className="m-light-near" />
    </div>
  );
}
