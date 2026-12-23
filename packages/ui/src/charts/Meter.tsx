// A single ratio against a limit (acceptance rate vs target, device battery). Fill carries severity; what
// is missing is hatched; the number and label are text, never colour alone.
import { cx } from "../primitives/index.ts";

export type MeterTone = "good" | "warning" | "danger" | "neutral";

const FILL: Record<MeterTone, string> = { good: "m-green", warning: "bg-attention", danger: "m-red", neutral: "m-heat-x" };

export interface MeterProps {
  readonly label: string;
  readonly value: number;
  readonly max: number;
  readonly display: string;
  readonly tone?: MeterTone;
  readonly target?: { readonly value: number; readonly label: string };
}

export function Meter({ label, value, max, display, tone = "neutral", target }: MeterProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const tgt = target && max > 0 ? Math.min(100, (target.value / max) * 100) : null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-ink-muted">{label}</span>
        <span className="m-tnum font-semibold text-ink">{display}</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={display}
        className={"m-hatch relative mt-2 h-3 rounded-full bg-sunken"}>
        <div className={cx("m-grow-x h-full rounded-full", FILL[tone])} style={{ width: `${pct}%` }} />
        {tgt !== null ? <span aria-hidden className="absolute -top-1 h-5 w-[3px] rounded-full bg-ink" style={{ left: `${tgt}%` }} /> : null}
      </div>
      {target ? <p className="mt-1 text-xs text-ink-subtle">{target.label}</p> : null}
    </div>
  );
}
