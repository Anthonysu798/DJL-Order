// The page customers sign in on, as the approved design draws it: no side rail, the site's name and a way to help at
// the top, the form in the middle of the left half, and the wall of food photos on the right (a strip above the form
// on a phone). It is its own `cx` root and renders the page's only <main>; the steps of the form are its children.
// Inside the customer frame the frame steps aside by itself (<main data-bare>, shop-shell/shell.css).
"use client";
import { useT } from "@maple/i18n";
import { HelpCircleIcon, Icon } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { PhotoWall } from "./PhotoWall.tsx";
import "./styles/auth-wall.css";

export interface AuthSplitLabels {
  /** The home link's name for a screen reader. The link always shows the site's name. */
  readonly home: string;
  readonly help: string;
  /** The round button on the photos, while they move and while they are paused. */
  readonly pauseWall: string;
  readonly playWall: string;
}

export interface AuthSplitProps {
  readonly children: ReactNode;
  readonly labels: AuthSplitLabels;
  /** The line under the form (the design's "Canada · Prices in CAD", Terms, Privacy). Left out, nothing is drawn.
      Inside it: plain text and links, `<span className="sp" />` to push what follows to the end, and
      `<p className="wb-au-claim">` for a line only a phone shows. */
  readonly footer?: ReactNode;
  /** The white card on the photos (an h2, then an optional dl of figures). Left out, the photos stand alone. */
  readonly note?: ReactNode;
}

/** A spoken name must hold the words on screen (WCAG 2.5.3), so the site's name leads when the label lacks it. */
const homeName = (site: string, label: string): string => (label.includes(site) ? label : `${site}, ${label}`);

export function AuthSplit({ children, labels, footer, note }: AuthSplitProps) {
  const t = useT();
  const site = t("common.appName");
  const home = homeName(site, labels.home);
  const Side = note ? "aside" : "div";
  return (
    <div className="cx m-plain">
      <div className="wb-au">
        <div className="wb-au-l">
          <header className="wb-au-top">
            <Link className="wm" href="/" aria-label={home === site ? undefined : home}>{site}</Link>
            <span className="wb-au-sp" />
            <Link className="wb-au-help" href="/help"><Icon icon={HelpCircleIcon} className="i s" />{labels.help}</Link>
          </header>
          <main id="main" data-bare className="wb-au-m">
            <div className="wb-au-in">{children}</div>
          </main>
          {footer ? <footer className="wb-au-ft">{footer}</footer> : null}
        </div>
        <Side className="wb-au-r">
          <div className="wb-au-p">
            <PhotoWall pauseLabel={labels.pauseWall} playLabel={labels.playWall} />
            {note ? <div className="wb-note">{note}</div> : null}
          </div>
        </Side>
      </div>
    </div>
  );
}
