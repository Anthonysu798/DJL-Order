// Keeps the tablet's screen on during a shift (08 §4.4). The browser drops the lock when the page is hidden, so it is
// asked for again whenever the page is back. Browsers without it simply follow the tablet's own sleep setting.
"use client";
import { useEffect } from "react";

export function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await navigator.wakeLock.request("screen").catch(() => null); // refused on low battery
      if (live) lock = next;
      else void next?.release();
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => { live = false; document.removeEventListener("visibilitychange", ask); void lock?.release(); };
  }, [on]);
}
