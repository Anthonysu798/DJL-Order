// Live-data indicator: a dot plus a word (visible from 1024px, screen-reader text always).
"use client";
import { useT } from "@maple/i18n";
import { cx } from "../primitives/index.ts";
import type { Connection } from "./types.ts";

const DOT: Record<Connection, string> = { live: "bg-success", stale: "bg-attention", down: "bg-danger" };

export function ConnectionDot({ state }: { readonly state: Connection }) {
  const t = useT();
  // Healthy is the quiet default: the status dot already says the store is live. Only trouble is drawn.
  if (state === "live") return <span role="status" className="sr-only">{t("shell.connection.live")}</span>;
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-[13px] text-ink-subtle">
      <span aria-hidden className={cx("size-2 rounded-full", DOT[state])} />
      <span className="hidden md:inline">{t(`shell.connection.${state}`)}</span>
      <span className="sr-only md:hidden">{t(`shell.connection.${state}`)}</span>
    </span>
  );
}
