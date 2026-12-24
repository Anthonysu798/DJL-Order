// Cart, checkout and the order page: one column on a phone, from 1024px the details at the left and the bill beside them. The
// loading blocks use the same parts, so nothing moves when the order arrives (docs/DESIGN.md, "Customer site").
import type { ReactNode } from "react";

/** The width of every customer page and of the bar above it: put it on <main>. */
export const PLAIN_WIDTH = "mx-auto w-full max-w-[1120px] px-4 sm:px-6";
/** Between two parts of a column: a thin rule, with the same room above and below it. */
export const PART = "border-t border-line py-8";
/** The page's one h1: the restaurant, or what went wrong. */
export const PAGE_TITLE = "text-[28px] leading-[1.2] font-medium tracking-[-0.01em] text-balance break-words text-ink sm:text-[30px]";

interface Props { readonly children: ReactNode }

/** Holds LeadPart, BillPart and DetailsPart, in that order: also the reading order on a phone. */
export function SplitSheet({ children }: Props) {
  return <div className="md:grid md:min-h-[calc(100dvh-7rem)] md:grid-cols-[minmax(0,1fr)_380px] md:grid-rows-[auto_1fr] md:gap-x-16">{children}</div>;
}

/** What the page is about. */
export function LeadPart({ children }: Props) {
  return <div className="min-w-0 py-8 md:col-start-1 md:row-start-1">{children}</div>;
}

/** The bill stays in view while the details scroll. The upright rule runs the whole height of the page. */
export function BillPart({ children }: Props) {
  return (
    <div className="relative min-w-0 border-t border-line py-8 md:col-start-2 md:row-span-2 md:row-start-1 md:border-t-0 md:before:absolute md:before:inset-y-0 md:before:-left-8 md:before:w-px md:before:bg-line">
      <div className="md:sticky md:top-16">{children}</div>
    </div>
  );
}

export function DetailsPart({ children }: Props) {
  return <div className="min-w-0 pb-8 md:col-start-1 md:row-start-2">{children}</div>;
}
