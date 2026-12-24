// Loading, empty and error states shared by every widget. Skeletons match the final layout (no shift), no shimmer.
import { useT } from "@maple/i18n/agent";
import type { ReactNode } from "react";
import { AlertIcon, DoneIcon, Icon, InfoIcon } from "./Icon.tsx";

export function Skeleton({ rows = 3 }: { readonly rows?: number }) {
  const t = useT();
  return (
    <div className="w-root" aria-busy="true">
      <span className="sr-only" role="status">{t("agent.widget.loading")}</span>
      <div className="w-skel w-skel--title" />
      {Array.from({ length: rows }, (_, i) => <div key={i} className="w-skel" />)}
    </div>
  );
}

const TONE_ICON = { danger: AlertIcon, warning: AlertIcon, info: InfoIcon, done: DoneIcon } as const;

/** `live={false}`: it sits inside a live region that is already on the page. */
export function Notice({ tone, live = true, children }: { readonly tone: keyof typeof TONE_ICON; readonly live?: boolean; readonly children: ReactNode }) {
  // Errors interrupt (alert); the rest is announced politely (status).
  const role = tone === "danger" ? "alert" : "status";
  return (
    <div className={`w-notice${tone === "info" ? "" : ` w-notice--${tone}`}`} role={live ? role : undefined}>
      <Icon icon={TONE_ICON[tone]} />
      <div>{children}</div>
    </div>
  );
}

export function ErrorState({ message }: { readonly message?: string }) {
  const t = useT();
  return (
    <div className="w-root">
      <Notice tone="danger">{message || t("agent.widget.error")}</Notice>
    </div>
  );
}

export function EmptyState({ children }: { readonly children: ReactNode }) {
  return <p className="w-muted">{children}</p>;
}
