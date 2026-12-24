"use client";
import { useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { useState } from "react";
import { ASSISTANTS } from "../assistants.ts";
import { AssistantName } from "../AssistantName.tsx";

const LAP = "flex gap-[clamp(40px,5cqi,76px)] pr-[clamp(40px,5cqi,76px)]";

/** The same row twice, moved by half its width, so the loop has no seam. Pointing at it stops it, and so does its button, which
 * shows itself to people who use the keyboard (WCAG 2.2.2). */
export function AssistantStrip() {
  const t = useT(), [stopped, setStopped] = useState(false);
  const lap = ASSISTANTS.map((a) => <span key={a.name} className="flex items-center gap-3 text-[clamp(20px,1.9cqi,27px)] leading-none font-medium tracking-[-0.03em] whitespace-nowrap"><AssistantName assistant={a} size={30} /></span>);
  return (
    <div className="relative mt-6.5">
      <div className="strip overflow-hidden"><div className={cn("run flex w-max", stopped && "[animation-play-state:paused]")}><div className={LAP}>{lap}</div><div className={LAP} aria-hidden>{lap}</div></div></div>
      <button type="button" onClick={() => { setStopped(!stopped); }} className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:-bottom-14 focus-visible:left-1/2 focus-visible:min-h-11 focus-visible:-translate-x-1/2 focus-visible:bg-white focus-visible:px-4 focus-visible:text-[16px] focus-visible:font-medium focus-visible:text-coal">{t(stopped ? "landing.hero.move" : "landing.hero.stop")}</button>
    </div>
  );
}
