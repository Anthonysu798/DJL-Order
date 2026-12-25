// The wordmark: the name, in the narrow cut of the text face. `compact` is its size beside the mark in the sidebar.
import { cn } from "../primitives/index.ts";

export function Brand({ name = "DJL Order", compact = false }: { readonly name?: string; readonly compact?: boolean }) {
  return <span className={cn("font-display leading-none font-semibold tracking-[-0.02em] text-ink", compact ? "block truncate text-[19px]" : "text-[23px]")}>{name}</span>;
}

/** The mark: a yellow letter on a black tile. It stands for the name where the sidebar is a rail. */
export function BrandMark({ letter = "D" }: { readonly letter?: string }) {
  return <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-ink font-display text-[20px] leading-none font-bold text-sun">{letter}</span>;
}
