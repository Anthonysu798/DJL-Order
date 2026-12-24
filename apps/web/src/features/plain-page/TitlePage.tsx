// A page about one thing: its name and what it is for at the left, the thing itself at the right; stacked on a phone.
import type { ReactNode } from "react";
import { PAGE_TITLE, PLAIN_WIDTH } from "./SplitSheet.tsx";

interface Props {
  readonly title: ReactNode;
  readonly lead?: ReactNode;
  /** To be read before the rest: that this is a draft. */
  readonly note?: ReactNode;
  /** What else there is: a way back, how to reach a person. Under the title, and at the end of the page on a phone. */
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}

export function TitlePage({ title, lead, note, aside, children }: Props) {
  return (
    <main id="main" className={`${PLAIN_WIDTH} flex-1 pt-8 pb-20 sm:pt-12 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-[auto_1fr] md:gap-x-16`}>
      <div className="min-w-0">
        <h1 className={PAGE_TITLE}>{title}</h1>
        {lead ? <p className="mt-2 max-w-[44ch] text-base text-pretty text-ink-muted">{lead}</p> : null}
        {note ? <div className="mt-6">{note}</div> : null}
      </div>
      <div className="mt-8 min-w-0 md:col-start-2 md:row-span-2 md:row-start-1 md:mt-0">{children}</div>
      {aside ? <div className="mt-8 min-w-0 md:col-start-1 md:mt-6">{aside}</div> : null}
    </main>
  );
}
