// Tells the card under the pointer where the pointer is, so its light can follow (m-glow in styles/surfaces.css, and every
// card of the dashboard). One
// listener for the whole page, at most once per frame, and none at all on touch screens.
"use client";
import { useEffect } from "react";

export function PointerLight() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const card = e.target instanceof Element ? e.target.closest<HTMLElement>(".m-glow, .m-ground .m-card") : null;
        if (!card) return;
        const box = card.getBoundingClientRect();
        card.style.setProperty("--px", `${Math.round(e.clientX - box.left)}px`);
        card.style.setProperty("--py", `${Math.round(e.clientY - box.top)}px`);
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); cancelAnimationFrame(frame); };
  }, []);
  return null;
}
