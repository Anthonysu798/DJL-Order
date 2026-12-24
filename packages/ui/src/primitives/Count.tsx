// A number that sits beside words: orders waiting, items in the cart. The words carry the meaning, never the colour.
import { cn } from "./cx.ts";

export type CountTone = "accent" | "plain" | "danger";

const TONE: Record<CountTone, string> = { accent: "bg-ink text-bg in-[[aria-current=page]]:bg-surface in-[[aria-current=page]]:text-ink", plain: "bg-sunken text-ink-muted", danger: "m-red" };

export function Count({ value, tone = "plain", className }: { readonly value: number | string; readonly tone?: CountTone; readonly className?: string }) {
  return (
    <span aria-hidden className={cn("m-tnum inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-xs whitespace-nowrap leading-none font-medium", TONE[tone], className)}>
      {value}
    </span>
  );
}
