// The "+" on a dish card: one dish at a time goes to the order, and the card that was tapped shows how it went (a
// spinner, then a tick for a moment, or the reason it failed). The page around the menu decides where the dish goes.
"use client";
import type { PublicItem } from "@maple/contracts";
import { useEffect, useRef, useState } from "react";
import type { AddLine } from "../shop-cart/index.ts";
import type { AddState } from "./MenuCard.tsx";
import { plainLine } from "./menuModel.ts";

/** Resolves true when the dish is in the order and false when it is not; a page that does not say returns nothing. */
export type AddAnswer = Promise<boolean> | undefined;
const DONE_MS = 1600;

export function useQuickAdd(onAdd: (line: AddLine) => AddAnswer) {
  const [pending, setPending] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const add = async (item: PublicItem) => {
    if (pending) return;
    const key = item.stable_key;
    if (timer.current) clearTimeout(timer.current);
    setDone(null);
    setFailed(null);
    setPending(key);
    const added = await onAdd(plainLine(item));
    setPending(null);
    if (added === true) { setDone(key); timer.current = setTimeout(() => setDone(null), DONE_MS); }
    else if (added === false) setFailed(key);
  };
  const stateOf = (key: string): AddState => (pending === key ? "pending" : done === key ? "done" : "idle");
  return { add, stateOf, failed, forget: () => setFailed(null) };
}
