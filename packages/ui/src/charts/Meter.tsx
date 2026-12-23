// A single ratio against a limit (acceptance rate vs target, device battery). Fill carries severity; the
// track is a lighter step of the same tone; the number and label are text, never colour alone.
import { cx } from "../primitives/index.ts";

export type MeterTone = "good" | "warning" | "danger" | "neutral";

const FILL: Record<MeterTone, string> = { good: "bg-success", warning: "bg-warning", danger: "bg-danger", neutral: "bg-series-1" };
const TRACK: Record<MeterTone, string> = { good: "bg-success-wash", warning: "bg-warning-wash", danger: "bg-danger-wash", neutral: "bg-sunken" };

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
        className={cx("relative mt-1.5 h-2 rounded-full", TRACK[tone])}>
        <div className={cx("h-full rounded-full transition-[width] duration-[400ms]", FILL[tone])} style={{ width: `${pct}%` }} />
        {tgt !== null ? <span aria-hidden className="absolute -top-1 h-4 w-0.5 rounded-full bg-ink-muted" style={{ left: `${tgt}%` }} /> : null}
      </div>
      {target ? <p className="mt-1 text-xs text-ink-subtle">{target.label}</p> : null}
    </div>
  );
}
