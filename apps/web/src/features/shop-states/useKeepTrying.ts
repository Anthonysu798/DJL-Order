"use client";
import { useEffect, useRef } from "react";

export const TRY_AGAIN_MS = 10_000;

/** Calls `retry` every ten seconds while `on`, and at once when the tablet is back online. */
export function useKeepTrying(retry: () => void, on: boolean): void {
  const latest = useRef(retry);
  useEffect(() => { latest.current = retry; });
  useEffect(() => {
    if (!on) return;
    const again = () => latest.current();
    const timer = window.setInterval(again, TRY_AGAIN_MS);
    window.addEventListener("online", again);
    return () => { window.clearInterval(timer); window.removeEventListener("online", again); };
  }, [on]);
}

/** The restaurant's dashboard, with or without a language in front (/m, /en/m/orders). */
export const isDashboard = (path: string): boolean => /^(\/[a-z]{2}(-[a-z]+)?)?\/m(\/|$)/i.test(path);
