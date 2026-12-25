// Re-reads the numbers every 15 s while the page is visible. A failed read keeps the last numbers and says how old they are.
// The reads are marked as background: an open board nobody touches must still time out (09 §1).
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { useEffect, useState } from "react";
import { BACKGROUND } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

const EVERY_MS = 15_000;

export function useLiveNumbers(initial: LiveNumbers): { readonly live: LiveNumbers; readonly stale: boolean } {
  const [live, setLive] = useState(initial);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let open = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      apiCall<LiveNumbers>("GET", "/v1/admin/live", undefined, BACKGROUND).then((n) => { if (open) { setLive(n); setStale(false); } }, () => { if (open) setStale(true); });
    };
    const id = setInterval(read, EVERY_MS);
    document.addEventListener("visibilitychange", read);
    return () => { open = false; clearInterval(id); document.removeEventListener("visibilitychange", read); };
  }, []);
  return { live, stale };
}
