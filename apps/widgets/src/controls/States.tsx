// Loading, empty and error states shared by every widget. Skeletons match the final layout (no shift), no shimmer.
import { useT } from "@maple/i18n/agent";
import type { ReactNode } from "react";

export function Skeleton({ rows = 3 }: { readonly rows?: number }) {
  const t = useT();
  return (
    <div className="w-root" aria-busy="true">
      <span className="sr-only" role="status">{t("agent.widget.loading")}</span>
      <div className="w-skel w-skel--title" />
      {Array.from({ length: rows }, (_, i) => <div key={i} className="w-skel w-skel--row" />)}
    </div>
  );
}

export function Notice({ tone, children }: { readonly tone: "danger" | "warning" | "info"; readonly children: ReactNode }) {
  // Errors interrupt (alert); warnings and info are announced politely (status).
  return (
    <div className={`w-notice${tone === "info" ? "" : ` w-notice--${tone}`}`} role={tone === "danger" ? "alert" : "status"}>
      {children}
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
  return <p className="w-empty">{children}</p>;
}
