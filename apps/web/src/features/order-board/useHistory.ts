// Today's finished or missed orders (GET /v1/merchant/orders?view=today|missed). Read when the tab opens and again
// whenever the live snapshot changes (an order finishing moves it here).
"use client";
import type { BoardResponse } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchBoard } from "./boardApi.ts";
import type { BoardScope } from "./boardModel.ts";

export type HistoryView = "today" | "missed";
export type HistoryState = { readonly kind: "loading" } | { readonly kind: "error" } | { readonly kind: "ready"; readonly data: BoardResponse };

export function useHistory(scope: BoardScope, view: HistoryView | null, revision: number): { readonly state: HistoryState; readonly retry: () => void } {
  const [state, setState] = useState<HistoryState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const shownView = useRef<HistoryView | null>(null);

  useEffect(() => {
    if (!view) return;
    let live = true;
    // Keep showing the current list while refreshing the same tab; a different tab starts from a skeleton.
    if (shownView.current !== view) setState({ kind: "loading" });
    fetchBoard(scope, view).then(
      (data) => { if (live) { shownView.current = view; setState({ kind: "ready", data }); } },
      () => { if (live) setState((s) => (s.kind === "ready" && shownView.current === view ? s : { kind: "error" })); },
    );
    return () => { live = false; };
  }, [scope, view, revision, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { state, retry };
}
