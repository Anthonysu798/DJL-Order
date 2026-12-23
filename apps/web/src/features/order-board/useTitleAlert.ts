// The browser tab says an order is waiting (08 §4.3): the count is always there, and it alternates with the page's own
// title while the tab is in the background, unless reduced motion is on.
"use client";
import { useEffect } from "react";

export function useTitleAlert(waiting: number, text: string): void {
  useEffect(() => {
    if (waiting === 0) return;
    const page = document.title;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let shown = true;
    const paint = () => {
      document.title = shown || still || !document.hidden ? text : page;
      shown = !shown;
    };
    paint();
    const id = window.setInterval(paint, 1000);
    return () => { window.clearInterval(id); document.title = page; };
  }, [waiting, text]);
}
