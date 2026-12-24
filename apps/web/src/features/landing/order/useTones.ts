// The demo's sounds, made on the spot. Off until somebody turns them on; nothing is downloaded.
"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type Tone = (hz: number, ms: number, at?: number, gain?: number, type?: OscillatorType) => void;

export function useTones(): { readonly on: boolean; readonly toggle: () => void; readonly tone: Tone } {
  const [on, setOn] = useState(false);
  const loud = useRef(false), audio = useRef<AudioContext>(undefined);
  useEffect(() => () => { void audio.current?.close(); }, []);
  const toggle = useCallback(() => { loud.current = !loud.current; setOn(loud.current); }, []);
  const tone = useCallback<Tone>((hz, ms, at = 0, gain = 0.06, type = "sine") => {
    if (!loud.current) return;
    const ctx = (audio.current ??= new AudioContext()), start = ctx.currentTime + at, osc = ctx.createOscillator(), vol = ctx.createGain();
    osc.type = type; osc.frequency.value = hz;
    vol.gain.setValueAtTime(0, start); vol.gain.linearRampToValueAtTime(gain, start + 0.004); vol.gain.exponentialRampToValueAtTime(0.0001, start + ms / 1000);
    osc.connect(vol).connect(ctx.destination); osc.start(start); osc.stop(start + ms / 1000 + 0.02);
  }, []);
  return { on, toggle, tone };
}
