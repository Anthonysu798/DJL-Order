// The assistants that can reach DJL Order. "Supports MCP" is about them; only Claude has carried our full test orders (assistants.ts).
import { cn } from "@maple/ui";
import { ASSISTANTS } from "../assistants.ts";
import { AssistantName } from "../AssistantName.tsx";
import type { T } from "../types.ts";

/** Every other cell is a shade lighter, for four columns and for two. */
const shade = (k: number) => cn((Math.floor(k / 4) + (k % 4)) % 2 === 0 && "lit", (Math.floor(k / 2) + (k % 2)) % 2 === 0 && "lit2");

export function Agents({ t }: { readonly t: T }) {
  return (
    <section id="agents" className="overflow-hidden bg-coal py-[clamp(72px,6.8cqi,98px)] text-white">
      <div className="lp-wrap lp-pad flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
        <h2 className="lp-title"><span className="text-ash">{t("landing.agents.one")}</span><br />{t("landing.agents.every")}</h2>
        <p data-m="aside" className="w-[min(430px,100%)] text-[18px] leading-[1.5] text-bone">{t("landing.agents.lead")}</p>
      </div>
      <div className="mt-[clamp(36px,4cqi,56px)] border-y border-seam">
        <div className="lp-wrap lp-pad">
          <div className="relative">
            <ul data-m="cells" className="grid8 grid grid-cols-4 border-l border-seam">
              {ASSISTANTS.map((a, k) => (
                <li key={a.name} className={cn("ag box-content flex h-[clamp(150px,13.2cqi,190px)] flex-col items-center justify-center gap-3.5 px-2.5 text-center", shade(k))}>
                  <span className="agn flex items-center gap-3 text-[clamp(21px,2cqi,29px)] leading-[1.1] font-medium tracking-[-0.035em]"><AssistantName assistant={a} size={34} /></span>
                  <span className="ags text-[16px] leading-[1.3] text-ash">{t(a.tried ? "landing.agents.tried" : "landing.agents.supports")}</span>
                </li>
              ))}
            </ul>
            <span aria-hidden>{["25%", "50%", "75%"].map((left) => <span key={left} className="cross four top-1/2" style={{ left }} />)}{["25%", "50%", "75%"].map((top) => <span key={top} className="cross two left-1/2" style={{ top }} />)}</span>
          </div>
        </div>
      </div>
      <p className="lp-wrap lp-pad mt-6 text-[16px] leading-[1.5] text-ash">{t("landing.agents.note")}</p>
    </section>
  );
}
