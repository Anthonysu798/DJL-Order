// New-order alert (specs/08 §4.1, §4.3, §12): a chime once per arriving order, a single visual pulse, and an
// assertive announcement; an order still waiting after a minute rings again, louder. Browsers block audio until the user has interacted, so the chime is armed by the first
// tap or key press on the page. The mute choice is kept on this device (localStorage).
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { arrivals, reminderDue } from "./boardModel.ts";
import { playChime } from "./chime.ts";

const MUTE_KEY = "maple.board.sound";
const REDUCE = "(prefers-reduced-motion: reduce)";

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(REDUCE); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(REDUCE).matches,
    () => true, // server render: no pulse until the client knows
  );
}

export interface NewOrderAlert {
  readonly muted: boolean;
  readonly toggleMute: () => void;
  /** False until the first interaction; the board shows a prompt meanwhile (unless muted). */
  readonly armed: boolean;
  /** Arms the chime from an explicit "Turn on sound" press (any tap or key press also does). */
  readonly arm: () => void;
  /** Orders that arrived in the latest update; their cards pulse once (never with reduced motion). */
  readonly pulse: ReadonlySet<string>;
  /** Short codes of the latest arrivals, for the assertive live region. */
  readonly announced: readonly string[];
}

/** `nowMs` follows the server clock and ticks every second, so a reminder rings on time. */
export function useNewOrderAlert(orders: readonly BoardOrder[] | undefined, nowMs: number): NewOrderAlert {
  const reduced = useReducedMotion();
  const [muted, setMuted] = useState(false);
  const [armed, setArmed] = useState(false);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [announced, setAnnounced] = useState<readonly string[]>([]);
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const lastRing = useRef(0);

  useEffect(() => { setMuted(window.localStorage.getItem(MUTE_KEY) === "off"); }, []);

  const arm = useCallback(() => {
    if (!audio.current && typeof window.AudioContext === "function") audio.current = new window.AudioContext();
    void audio.current?.resume();
    setArmed(true);
  }, []);

  useEffect(() => {
    if (armed) return;
    // "click", not "pointerdown": arming hides the sound prompt, and a layout shift between pointerdown and click
    // would make the very first tap on a card miss its button. Click and keydown both count as user activation.
    window.addEventListener("click", arm, true);
    window.addEventListener("keydown", arm, true);
    return () => { window.removeEventListener("click", arm, true); window.removeEventListener("keydown", arm, true); };
  }, [armed, arm]);

  useEffect(() => {
    if (!orders) return;
    if (seen.current === null) {
      // Orders already waiting at load are shown, not chimed: the chime means "something new just came in".
      seen.current = new Set(orders.filter((o) => o.status === "PLACED").map((o) => o.order_id));
      return;
    }
    const ids = arrivals(seen.current, orders);
    if (ids.length === 0) return;
    for (const id of ids) seen.current.add(id);
    setFresh(new Set(ids));
    setAnnounced(orders.filter((o) => ids.includes(o.order_id)).map((o) => o.short_code));
    lastRing.current = Date.now();
    if (muted) return;
    if (audio.current?.state === "running") playChime(audio.current);
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([200, 100, 200]);
  }, [orders, muted]);

  useEffect(() => {
    if (muted || !orders || audio.current?.state !== "running" || !reminderDue(orders, nowMs, lastRing.current)) return;
    lastRing.current = nowMs;
    playChime(audio.current, "waiting");
    navigator.vibrate?.([300, 100, 300, 100, 300]);
  }, [orders, muted, nowMs]);

  useEffect(() => () => { void audio.current?.close(); }, []);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      window.localStorage.setItem(MUTE_KEY, m ? "on" : "off");
      return !m;
    });
  }, []);

  return { muted, toggleMute, armed, arm, pulse: reduced ? new Set() : fresh, announced };
}
