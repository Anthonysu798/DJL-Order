// Live "New total $X" for Accept with changes (specs/08 §4.3): asks the server to price the removals, debounced so
// stepping quickly sends one request, and ignores answers that arrive after a newer request was sent.
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { previewChanges } from "./boardApi.ts";
import type { PreviewState, Removal } from "./changesModel.ts";

const DEBOUNCE_MS = 300;

export function useChangesPreview(orderId: string, removals: readonly Removal[]): { readonly state: PreviewState; readonly retry: () => void } {
  const [state, setState] = useState<PreviewState>({ kind: "none" });
  const [attempt, setAttempt] = useState(0);
  const seq = useRef(0);
  const wire = JSON.stringify(removals);

  useEffect(() => {
    const mine = ++seq.current;
    const list = JSON.parse(wire) as Removal[];
    if (list.length === 0) { setState({ kind: "none" }); return; }
    setState({ kind: "loading" });
    const timer = window.setTimeout(() => {
      previewChanges(orderId, list).then(
        (preview) => { if (mine === seq.current) setState({ kind: "ready", preview }); },
        () => { if (mine === seq.current) setState({ kind: "error" }); },
      );
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [orderId, wire, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { state, retry };
}
