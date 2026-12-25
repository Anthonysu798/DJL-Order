// A strip of two to four numbers at the top of a console page: how much there is, and under each the part of it that
// needs attention. One card, thin rules between the numbers; never a chart.
import { cx } from "@maple/ui";
import type { ReactNode } from "react";

export interface Figure {
  readonly label: string;
  /** Already formatted for the reader's language. */
  readonly value: ReactNode;
  readonly note?: ReactNode;
  /** The note reports something wrong: it is set in red. */
  readonly bad?: boolean;
}

export function FigureStrip({ figures }: { readonly figures: readonly Figure[] }) {
  const four = figures.length >= 4;
  return (
    <dl className={cx("m-card grid grid-cols-2 overflow-hidden", four ? "lg:grid-cols-4" : figures.length === 3 ? "sm:grid-cols-3" : "")}>
      {figures.map((f, i) => (
        <div key={f.label} className={cx("min-w-0 border-line p-5 sm:p-6", i % 2 === 1 && "border-l", i >= 2 && "border-t", four ? "lg:border-t-0" : "sm:border-t-0", i > 0 && i % 2 === 0 && (four ? "lg:border-l" : "sm:border-l"), figures.length === 3 && i === 2 && "col-span-2 sm:col-span-1")}>
          <dt className="text-sm text-pretty text-ink-subtle">{f.label}</dt>
          <dd className="m-tnum mt-2 truncate font-display text-[34px] leading-10 font-medium tracking-[-0.02em] text-ink">{f.value}</dd>
          {f.note ? <dd className={cx("mt-1 text-sm text-pretty", f.bad ? "font-medium text-danger" : "text-ink-subtle")}>{f.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
