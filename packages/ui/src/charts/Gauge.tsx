// One share of a whole as a half ring of ticks (acceptance rate): lit ticks up to the value, a longer tick at the target.
// The figure stands in the middle as text; the ring only repeats it.
import { cn } from "../primitives/index.ts";
import type { MeterTone } from "./Meter.tsx";

export interface GaugeProps {
  readonly label: string;
  /** 0 to 100. */
  readonly percent: number;
  readonly display: string;
  readonly note?: string;
  readonly tone?: MeterTone;
  readonly target?: { readonly percent: number; readonly label: string };
}

const TICKS = 45;
const LIT: Record<MeterTone, string> = { good: "stroke-success", warning: "stroke-attention", danger: "stroke-danger", neutral: "stroke-series-1" };

function tick(i: number, from: number, to: number) {
  const angle = Math.PI * (1 - i / (TICKS - 1));
  const at = (r: number) => [100 + r * Math.cos(angle), 100 - r * Math.sin(angle)].map((n) => n.toFixed(2));
  const [x1, y1] = at(from);
  const [x2, y2] = at(to);
  return { x1, y1, x2, y2 };
}

export function Gauge({ label, percent, display, note, tone = "neutral", target }: GaugeProps) {
  const value = Math.min(100, Math.max(0, percent));
  const lit = Math.round((value / 100) * TICKS);
  const goal = target ? Math.round((target.percent / 100) * (TICKS - 1)) : -1;
  return (
    <div className="mx-auto w-full max-w-[300px]">
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)} aria-valuetext={display} className="relative">
        <svg viewBox="0 0 200 108" aria-hidden className="block w-full">
          {Array.from({ length: TICKS }, (_, i) => (
            <line key={i} {...tick(i, i === goal ? 70 : 76, i === goal ? 100 : 94)} strokeWidth={i === goal ? 4 : 3} strokeLinecap="round"
              className={cn(i === goal ? "stroke-ink" : i < lit ? LIT[tone] : "stroke-series-muted")}
              style={{ animation: `m-fade 260ms ${i * 14}ms linear both` }} />
          ))}
        </svg>
        <p className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1.5">
          <span className="m-figure text-[52px] text-ink">{display}</span>
          {note ? <span className="m-tnum text-[13px] text-ink-subtle">{note}</span> : null}
        </p>
      </div>
      {target ? <p className="mt-3 flex items-center justify-center gap-2 text-[13px] text-ink-subtle"><span aria-hidden className="h-3 w-[3px] rounded-full bg-ink" />{target.label}</p> : null}
    </div>
  );
}
