// A number that sits beside words: orders waiting, items in the cart. The words carry the meaning, never the colour.
import { cn } from "./cx.ts";

export type CountTone = "accent" | "plain" | "danger";

const TONE: Record<CountTone, string> = { accent: "bg-accent text-on-accent", plain: "bg-accent-wash text-ink-muted", danger: "bg-danger-wash text-danger" };

export function Count({ value, tone = "plain", className }: { readonly value: number | string; readonly tone?: CountTone; readonly className?: string }) {
  return (
    <span aria-hidden className={cn("m-tnum inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-xs leading-none font-medium", TONE[tone], className)}>
      {value}
    </span>
  );
}
