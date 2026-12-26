// Counts a wait down to zero. The end is a time on the clock, so a tab that slept catches up instead of drifting.
"use client";
import { useEffect, useState } from "react";

const LONGEST_WAIT_S = 3600;

/** A wait we can show: whole seconds, never negative, never longer than an hour. Anything else is "no wait known". */
export function waitSeconds(given: number | undefined): number {
  if (given === undefined || !Number.isFinite(given) || given <= 0) return 0;
  return Math.min(LONGEST_WAIT_S, Math.ceil(given));
}

export const secondsLeft = (endsAtMs: number, nowMs: number): number => Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));

/** Seconds left of a wait that starts when the screen appears. */
export function useCountdown(seconds: number): number {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    setLeft(seconds);
    if (seconds <= 0) return;
    const endsAt = Date.now() + seconds * 1000;
    const id = window.setInterval(() => {
      const now = secondsLeft(endsAt, Date.now());
      setLeft(now);
      if (now <= 0) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [seconds]);
  return left;
}
