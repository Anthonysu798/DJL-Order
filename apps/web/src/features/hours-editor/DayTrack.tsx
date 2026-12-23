// 24-hour strip for one weekday: filled spans for open windows, a hatched tail when a window runs past midnight.
// Decorative (aria-hidden): the times are always present as text in the row.
import { span, type Weekly } from "./hoursModel.ts";

const DAY = 1440;

export function DayTrack({ windows }: { readonly windows: readonly Weekly[] }) {
  return (
    <div aria-hidden className="relative h-2.5 w-full overflow-hidden rounded-full bg-sunken">
      {[6, 12, 18].map((h) => <span key={h} className="absolute inset-y-0 w-px bg-line" style={{ left: `${(h / 24) * 100}%` }} />)}
      {windows.map((w) => {
        const [s, e] = span(w);
        const end = Math.min(e, DAY);
        return (
          <span key={`${w.opens_at}-${w.closes_at}-${w.service}`}>
            <span className="absolute inset-y-0 rounded-full bg-success" style={{ left: `${(s / DAY) * 100}%`, width: `${((end - s) / DAY) * 100}%` }} />
            {e > DAY ? <span className="absolute inset-y-0 right-0 w-1.5 rounded-r-full bg-success/50" /> : null}
          </span>
        );
      })}
    </div>
  );
}
