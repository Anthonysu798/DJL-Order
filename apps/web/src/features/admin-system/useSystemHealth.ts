// Reads the system figures again every 10 s while the page is visible. Marked as background, so watching this page does
// not keep a console session alive (09 §1). A failed read keeps the last figures and says so.
"use client";
import type { SystemHealth } from "@maple/contracts";
import { useEffect, useState } from "react";
import { BACKGROUND } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

const EVERY_MS = 10_000;

export function useSystemHealth(initial: SystemHealth): { readonly health: SystemHealth; readonly stale: boolean } {
  const [health, setHealth] = useState(initial);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let open = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      apiCall<SystemHealth>("GET", "/v1/admin/system", undefined, BACKGROUND).then((h) => { if (open) { setHealth(h); setStale(false); } }, () => { if (open) setStale(true); });
    };
    const id = setInterval(read, EVERY_MS);
    document.addEventListener("visibilitychange", read);
    return () => { open = false; clearInterval(id); document.removeEventListener("visibilitychange", read); };
  }, []);
  return { health, stale };
}
