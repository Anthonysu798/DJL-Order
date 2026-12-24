// Reads something again every few seconds while the page is on screen, and at once when it comes back: from another tab, a
// locked phone, or no network. Never two at a time, so a slow connection isn't flooded.
"use client";
import { useEffect, useRef } from "react";

/** `everyMs` null = nothing to wait for any more. */
export function usePoll(read: () => Promise<void>, everyMs: number | null): void {
  const latest = useRef(read);
  useEffect(() => { latest.current = read; }, [read]);
  useEffect(() => {
    if (everyMs === null) return;
    let running = false;
    const run = () => {
      if (running || document.visibilityState !== "visible") return;
      running = true;
      void latest.current().finally(() => { running = false; });
    };
    const id = window.setInterval(run, everyMs);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("online", run);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", run); window.removeEventListener("online", run); };
  }, [everyMs]);
}
