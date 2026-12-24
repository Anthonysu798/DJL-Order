// Starts the scroll scenes once the page has settled. Without it, or with reduced motion, everything is simply in place.
"use client";
import { useLocale } from "@maple/i18n";
import { useEffect } from "react";
import { loadGsap, MOTION_OK } from "./loadGsap.ts";
import { setScenes } from "./scenes.ts";

export function ScrollMotion({ of }: { readonly of: string }) {
  const locale = useLocale();
  useEffect(() => {
    const root = document.getElementById(of);
    if (!root || !matchMedia(MOTION_OK).matches) return undefined;
    let undo: (() => void) | undefined, left = false;
    void loadGsap().then((motion) => { if (!left) undo = setScenes(motion, root); });
    return () => { left = true; undo?.(); };
  }, [of, locale]);
  return null;
}
