// Keeps the counts in the side list and the bell current: the three queues are read again every minute while the page is
// visible. These reads are marked as background, so an open tab nobody touches still times out (09 §1).
"use client";
import type { AdminStoreList, ExceptionList, SupportCaseList } from "@maple/contracts";
import { useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";
import type { Role } from "./navigation.ts";
import { waitingFrom, type Waiting } from "./notices.ts";

const EVERY_MS = 60_000;
export const BACKGROUND = { "X-Maple-Background": "1" } as const;
const quiet = <T,>(path: `/v1/admin/${string}`): Promise<T | null> => apiCall<T>("GET", path, undefined, BACKGROUND).catch(() => null);

export function useWaiting(initial: Waiting, role: Role): Waiting {
  const [waiting, setWaiting] = useState(initial);
  useEffect(() => { setWaiting(initial); }, [initial]);
  useEffect(() => {
    let open = true;
    const read = async () => {
      if (document.visibilityState !== "visible") return;
      const [stores, exceptions, cases] = await Promise.all([
        role === "OPS" || role === "ADMIN" ? quiet<AdminStoreList>("/v1/admin/stores?status=READY_FOR_REVIEW") : null,
        quiet<ExceptionList>("/v1/admin/exceptions?status=OPEN"),
        role === "FINANCE" ? null : quiet<SupportCaseList>("/v1/admin/support/cases"),
      ]);
      // Every read failed (offline, or the session ended): keep what is shown.
      if (open && (stores || exceptions || cases)) setWaiting(waitingFrom({ stores, exceptions, cases }));
    };
    const id = setInterval(() => void read(), EVERY_MS);
    return () => { open = false; clearInterval(id); };
  }, [role]);
  return waiting;
}
