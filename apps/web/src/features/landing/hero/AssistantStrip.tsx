import { ASSISTANTS } from "../assistants.ts";
import { AssistantName } from "../AssistantName.tsx";

const LAP = "flex gap-[clamp(40px,5cqi,76px)] pr-[clamp(40px,5cqi,76px)]";

/** The same row twice, moved by half its width, so the loop has no seam. Pointing at it stops it. */
export function AssistantStrip() {
  const lap = ASSISTANTS.map((a) => <span key={a.name} className="flex items-center gap-3 text-[clamp(20px,1.9cqi,27px)] leading-none font-medium tracking-[-0.03em] whitespace-nowrap"><AssistantName assistant={a} size={30} /></span>);
  return <div className="strip mt-6.5 overflow-hidden"><div className="run flex w-max"><div className={LAP}>{lap}</div><div className={LAP} aria-hidden>{lap}</div></div></div>;
}
