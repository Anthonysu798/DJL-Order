// The demo's story: typed on the phone, priced, sent to the tablet, accepted, cooked, handed over with a code.
"use client";
import { useT } from "@maple/i18n";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { lineCount, SAMPLE_ORDERS } from "./sampleOrders.ts";
import type { Tone } from "./useTones.ts";

type Stage = "type" | "think" | "bill" | "fly" | "live";
/** 0 new, 1 in the kitchen, 2 ready, 3 handed over. */
export type Step = 0 | 1 | 2 | 3;
export interface RunState {
  readonly order: number; readonly stage: Stage; readonly chars: number; readonly seen: number; readonly step: Step; readonly pressed: boolean;
  readonly keys: number; readonly leaving: boolean; readonly beat: number; readonly secondsLeft: number; readonly served: number;
}
const START: RunState = { order: 0, stage: "live", chars: 0, seen: 9, step: 0, pressed: false, keys: 0, leaving: false, beat: 0, secondsLeft: 299, served: 11 };
const NEXT: Readonly<Record<Step, Step>> = { 0: 1, 1: 2, 2: 3, 3: 3 };
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useOrderRun(tone: Tone) {
  const t = useT();
  const [state, patch] = useReducer((s: RunState, change: Partial<RunState> | ((s: RunState) => Partial<RunState>)) => ({ ...s, ...(typeof change === "function" ? change(s) : change) }), START);
  const now = useRef(state), timers = useRef<ReturnType<typeof setTimeout>[]>([]), clock = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => { now.current = state; });
  const clear = useCallback(() => { timers.current.forEach(clearTimeout); timers.current = []; }, []);
  useEffect(() => () => { clear(); clearInterval(clock.current); }, [clear]);
  const after = useCallback((ms: number, fn: () => void) => { timers.current.push(setTimeout(fn, ms)); }, []);

  /** The clock on the ticket only runs once somebody has used the demo. */
  const startClock = useCallback(() => {
    clearInterval(clock.current);
    if (!still()) clock.current = setInterval(() => { patch((s) => (s.stage === "live" && s.step === 0 && s.secondsLeft > 0 ? { secondsLeft: s.secondsLeft - 1 } : {})); }, 1000);
  }, []);

  const run = useCallback((order: number) => {
    const o = SAMPLE_ORDERS[order];
    if (!o) return;
    clear();
    const fresh = { order, step: 0, pressed: false, keys: 0, leaving: false, secondsLeft: 299 } as const, bump = (s: RunState) => ({ beat: s.beat + 1 });
    if (still()) { patch((s) => ({ ...fresh, stage: "live", seen: 9, ...bump(s) })); return; }
    patch({ ...fresh, stage: "type", chars: 0, seen: 0 });
    const ask = t(`landing.sample.${o.key}.ask`);
    let at = 220;
    [...ask].forEach((letter, n) => { after(at, () => { patch({ chars: n + 1 }); if (letter !== " ") tone(1500 + ((n + 1) * 37) % 300, 18, 0, 0.02, "square"); }); at += letter === " " ? 46 : 24; });
    after(at += 240, () => { patch((s) => ({ stage: "think", ...bump(s) })); tone(620, 90); tone(930, 110, 0.06); });
    after(at += 820, () => { patch((s) => ({ stage: "bill", seen: 0, ...bump(s) })); });
    for (let n = 1; n <= lineCount(o) + 1; n++) after(at += 170, () => { patch({ seen: n }); tone(880 + n * 60, 40, 0, 0.03); });
    after(at += 320, () => { patch({ stage: "fly" }); });
    after(at + 540, () => { patch((s) => ({ stage: "live", seen: 9, ...bump(s) })); tone(784, 260); tone(1047, 260, 0.16); tone(784, 260, 0.36); tone(1047, 360, 0.52); startClock(); });
  }, [after, clear, startClock, t, tone]);

  const advance = useCallback(() => {
    const { step, pressed, stage } = now.current;
    if (pressed || stage !== "live" || step > 2) return;
    if (!clock.current) startClock();
    const go = () => { patch((s) => ({ step: NEXT[step], pressed: false, leaving: false, beat: s.beat + 1, served: s.served + (step === 2 ? 1 : 0) })); tone(660, 110); tone(990, 160, 0.09); };
    if (still()) { go(); return; }
    tone(420, 50, 0, 0.09, "triangle");
    if (step < 2) { patch({ pressed: true }); after(440, go); return; }
    patch({ pressed: true, keys: 0 });
    for (let n = 1; n <= 4; n++) after(n * 150, () => { patch({ keys: n }); tone(700 + n * 90, 60, 0, 0.05); });
    after(1080, () => { patch({ leaving: true }); }); after(1380, go);
  }, [after, startClock, tone]);

  return { state, run, advance };
}
