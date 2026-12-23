// The store's ordering state, always visible in the top bar (specs/08 §4.2): a dot plus words,
// never colour alone.
"use client";
import { useT } from "@maple/i18n";
import { StatusDot, type Tone } from "../primitives/index.ts";
import type { StoreStatus } from "./types.ts";

function toneOf(status: StoreStatus): Tone {
  switch (status.kind) {
    case "open": return "success";
    case "busy": return "warning";
    case "paused":
    case "offline": return "danger";
    case "closed":
    case "notLive": return "neutral";
  }
}

export function StoreStatusPill({ status }: { readonly status: StoreStatus }) {
  const t = useT();
  const text = (() => {
    switch (status.kind) {
      case "open": return t("shell.status.open");
      case "busy": return t("shell.status.busy", { minutes: status.minutes });
      case "paused": return status.until ? t("shell.status.paused", { time: status.until }) : t("shell.status.pausedOpen");
      case "closed": return t("shell.status.closed", { time: status.opensAt });
      case "offline": return t("shell.status.offline");
      case "notLive": return t(`shell.status.${status.stage}`);
    }
  })();
  return (
    <span aria-live="polite" className="inline-flex min-h-9 min-w-0 items-center gap-2 rounded-full bg-[color-mix(in_srgb,var(--m-ink)_6%,transparent)] px-3 text-sm font-medium text-ink">
      <StatusDot tone={toneOf(status)} />
      <span className="truncate">{text}</span>
    </span>
  );
}
