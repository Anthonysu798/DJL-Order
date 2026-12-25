// A page about one thing, in the customer site's look: its name and what it is for at the top (the kit's title block),
// then the thing itself in one readable column. Used only inside the customer frame (CustomerShell), whose classes these
// are; the pages outside it (driver, restaurant desk) have their own.
import type { ReactNode } from "react";
import "./styles/plain.css";

interface Props {
  readonly title: ReactNode;
  readonly lead?: ReactNode;
  /** To be read before the rest: that this is a draft. */
  readonly note?: ReactNode;
  /** What else there is: a way back, how to reach a person. At the end of the page. */
  readonly aside?: ReactNode;
  /** Kept beside the column on a wide window and left out on a narrow one, so never the only way to anything. */
  readonly side?: ReactNode;
  readonly children: ReactNode;
}

export function TitlePage({ title, lead, note, aside, side, children }: Props) {
  return (
    <main id="main" className="main wb-pg">
      <div className="wb-pg-h">
        <h1>{title}</h1>
        {lead ? <p>{lead}</p> : null}
      </div>
      {note ? <div className="pp-note">{note}</div> : null}
      <div className={side ? "pp-cols" : undefined}>
        <div className="pp-body">{children}</div>
        {side ? <div className="pp-side">{side}</div> : null}
      </div>
      {aside ? <div className="pp-aside">{aside}</div> : null}
    </main>
  );
}
