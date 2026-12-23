// The signed-in person's saved addresses, default first; a guest simply has none (401). Used to start a delivery form.
"use client";
import type { AccountAddress, AccountAddresses } from "@maple/contracts";
import { useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";

export function useSavedAddresses(): readonly AccountAddress[] {
  const [list, setList] = useState<readonly AccountAddress[]>([]);
  useEffect(() => {
    let live = true;
    apiCall<AccountAddresses>("GET", "/v1/me/addresses").then((r) => { if (live) setList(r.addresses.filter((a) => a.line1 !== null)); }, () => undefined);
    return () => { live = false; };
  }, []);
  return list;
}
