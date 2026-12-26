// One button press at a time: busy, a toast with the reason when it fails, and "sign in again" when it is needed.
"use client";
import { useT } from "@maple/i18n";
import { toast } from "@maple/ui";
import { useState } from "react";
import { needsSignIn } from "../sign-in-again/index.ts";
import { posErrorKey } from "./posApi.ts";

export function usePosAction(onSignIn: () => void): { readonly busy: boolean; readonly run: (work: () => Promise<void>) => Promise<void> } {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (e) {
      if (needsSignIn(e)) onSignIn(); else toast({ tone: "danger", title: t(posErrorKey(e)) });
    } finally { setBusy(false); }
  };
  return { busy, run };
}
