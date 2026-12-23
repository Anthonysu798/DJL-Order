// Today's figures: read on the server, then again whenever the live board has a fresh snapshot.
"use client";
import type { TodayFigures } from "@maple/contracts";
import { useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";

export function useTodayFigures(storeId: string, initial: TodayFigures | null, revision: number): TodayFigures | null {
  const [figures, setFigures] = useState(initial);
  useEffect(() => {
    if (revision === 0 && initial) return;
    let live = true;
    apiCall<TodayFigures>("GET", `/v1/merchant/stores/${storeId}/today`).then((f) => { if (live) setFigures(f); }, () => undefined); // the last figures stay on screen
    return () => { live = false; };
  }, [storeId, revision, initial]);
  return figures;
}
