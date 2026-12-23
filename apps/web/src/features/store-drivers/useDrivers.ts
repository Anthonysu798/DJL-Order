// Loads the driver list for Settings and for the board's "who delivers" sheet.
"use client";
import type { StoreDriver } from "@maple/contracts";
import { useCallback, useEffect, useState } from "react";
import { driversApi } from "./driversApi.ts";

export type DriversState = { readonly kind: "loading" } | { readonly kind: "error" } | { readonly kind: "ready"; readonly drivers: readonly StoreDriver[] };

export function useDrivers(storeId: string): { readonly state: DriversState; readonly reload: () => Promise<void> } {
  const [state, setState] = useState<DriversState>({ kind: "loading" });
  const reload = useCallback(async () => {
    try {
      setState({ kind: "ready", drivers: await driversApi.list(storeId) });
    } catch {
      setState((s) => (s.kind === "ready" ? s : { kind: "error" }));
    }
  }, [storeId]);
  useEffect(() => { void reload(); }, [reload]);
  return { state, reload };
}
