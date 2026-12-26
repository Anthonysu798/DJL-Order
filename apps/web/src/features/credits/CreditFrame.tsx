// The frame of the three credit pages: the account column of the design, a way back where there is one, the title and
// what the page is for. The side rail and the top bar come from the layout around it.
import { ArrowLeft01Icon, Icon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import "./styles/credits.css";

interface Props {
  readonly title: ReactNode;
  readonly lead?: ReactNode;
  /** A link above the title, to the page this one belongs to. */
  readonly back?: { readonly href: string; readonly label: string };
  readonly children: ReactNode;
}

export function CreditFrame({ title, lead, back, children }: Props) {
  return (
    <main id="main" className="main">
      <div className="wb-pg cr-pg">
        {back ? <Link href={back.href} className="back-l"><Icon icon={ArrowLeft01Icon} className="i s" />{back.label}</Link> : null}
        <header className="wb-pg-h rise"><h1>{title}</h1>{lead ? <p>{lead}</p> : null}</header>
        {children}
      </div>
    </main>
  );
}

interface NoteProps { readonly icon: IconGlyph; readonly warn?: boolean; readonly children: ReactNode; readonly action?: ReactNode; readonly alert?: boolean; readonly className?: string }

/** One message with an icon and, perhaps, a way on. */
export function CreditNote({ icon, warn = false, alert = false, children, action, className }: NoteProps) {
  const look = ["cr-note", warn ? "warn" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <div className={look} role={alert ? "alert" : undefined}>
      <span className="st" aria-hidden="true"><Icon icon={icon} className="i" /></span>
      <p>{children}</p>
      {action}
    </div>
  );
}
