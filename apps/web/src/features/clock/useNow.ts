// Ticking clock for age timers. Starts at the server's render time so hydration matches, then ticks.
"use client";
import { useEffect, useState } from "react";

export function useNow(serverNowMs: number, everyMs = 1000): number {
  const [now, setNow] = useState(serverNowMs);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}
