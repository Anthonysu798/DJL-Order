// What a change would do, counted by the server before anyone presses the button (specs/09 §3.4).
"use client";
import type { AreaImpact, AreaImpactQuery } from "@maple/contracts";
import { useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";

export type Impact = AreaImpact | "loading" | "failed";

/** `ask` null: nothing to count yet. An answer about another choice never shows. */
export function useAreaImpact(ask: AreaImpactQuery | null): { readonly impact: Impact; readonly retry: () => void } {
  const query = ask ? new URLSearchParams(Object.entries(ask)).toString() : null;
  const [answer, setAnswer] = useState<{ query: string; impact: AreaImpact | "failed" } | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!query) return;
    const id = setTimeout(() => {
      apiCall<AreaImpact>("GET", `/v1/admin/areas/impact?${query}`).then((impact) => setAnswer({ query, impact }), () => setAnswer({ query, impact: "failed" }));
    }, 250);
    return () => clearTimeout(id);
  }, [query, round]);
  return { impact: answer && answer.query === query ? answer.impact : "loading", retry: () => { setAnswer(null); setRound((n) => n + 1); } };
}
