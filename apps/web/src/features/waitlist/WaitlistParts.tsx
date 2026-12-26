// What the two waitlist forms share, in the customer site's look: the button that sends, the message when sending fails,
// and what is shown once it is sent.
import { AlertCircleIcon, CheckmarkCircle02Icon, Icon } from "@maple/ui";
import type { ReactNode } from "react";
import "./styles/waitlist.css";

/** A real address has one @ with something on both sides and a dot after it; the server decides the rest. */
export const looksLikeEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** Busy blocks a second press (UX-006-3). */
export function SendButton({ busy, children }: { readonly busy: boolean; readonly children: ReactNode }) {
  return (
    <button type="submit" className="btn k d lg press wb-wide wl-go" disabled={busy} aria-busy={busy || undefined}>
      {busy ? <span className="wb-spin" aria-hidden="true" /> : null}{children}
    </button>
  );
}

export function Failed({ children }: { readonly children: ReactNode }) {
  return <p className="alert" role="alert"><Icon icon={AlertCircleIcon} className="i" />{children}</p>;
}

export function Sent({ title, body, action, children }: { readonly title: string; readonly body: string; readonly action?: ReactNode; readonly children?: ReactNode }) {
  return (
    <div role="status" className="wl-done">
      <span className="wb-ic"><Icon icon={CheckmarkCircle02Icon} className="i" /></span>
      <h2>{title}</h2>
      <p>{body}</p>
      {action ? <div className="wb-act">{action}</div> : null}
      {children}
    </div>
  );
}
