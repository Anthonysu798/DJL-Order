// "You missed an order" (MRC-008): shown when today's missed count goes up while this screen is open.
"use client";
import { useEffect, useRef, useState } from "react";

export function useMissedNotice(missedToday: number | undefined): { readonly missed: number; readonly dismiss: () => void } {
  const base = useRef<number | null>(null);
  const [missed, setMissed] = useState(0);
  useEffect(() => {
    if (missedToday === undefined) return;
    if (base.current === null || missedToday < base.current) base.current = missedToday; // first read, or a new day
    setMissed(missedToday - base.current);
  }, [missedToday]);
  return { missed, dismiss: () => { base.current = missedToday ?? null; setMissed(0); } };
}
