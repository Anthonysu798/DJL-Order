// Busy mode and timed pauses end by themselves on the server (specs/08 §5). This re-reads the store when that moment
// comes, so the header never says "Busy" or "Paused" after it is over, and times the "still busy?" question.
"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNow } from "../clock/index.ts";
import { useStore } from "./StoreContext.tsx";

const TICK_MS = 15_000;
/** The worker resumes a paused store on its own schedule; look a little after the end, then again. */
const LOOK_AFTER_MS = 5_000;

export interface StoreClock { readonly nowMs: number; readonly show: boolean; readonly dismiss: () => void }

export function useStoreClock(): StoreClock {
  const { view } = useStore();
  const router = useRouter();
  const nowMs = useNow(0, TICK_MS);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const ends = view.pause ? view.pause.until : view.busy.until;
  const over = ends !== null && nowMs > 0 && nowMs - Date.parse(ends) > LOOK_AFTER_MS;
  useEffect(() => { if (over) router.refresh(); }, [over, nowMs, router]);
  return { nowMs, show: nowMs > 0 && !over && dismissed !== view.busy.until, dismiss: () => setDismissed(view.busy.until) };
}
