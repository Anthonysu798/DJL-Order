// On the sign-up page: shows nothing, notes the partner whose link brought the owner here.
"use client";
import type { SignUpPartner } from "@maple/contracts";
import { useEffect } from "react";
import { rememberPartner } from "./partnerMemory.ts";

export function RememberPartner({ partner }: { readonly partner: SignUpPartner }) {
  useEffect(() => { rememberPartner(partner); }, [partner]);
  return null;
}
