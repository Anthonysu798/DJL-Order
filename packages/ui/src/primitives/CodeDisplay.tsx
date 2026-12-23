// Order short codes (K7P-2QX) and pickup codes: set like the number on a guest check, spaced for reading aloud.
import { cn } from "./cx.ts";

export function CodeDisplay({ code, size = "md", className }: { readonly code: string; readonly size?: "sm" | "md" | "lg"; readonly className?: string }) {
  const cls = size === "lg" ? "text-4xl tracking-[0.06em]" : size === "sm" ? "text-sm tracking-[0.04em]" : "text-2xl tracking-[0.04em]";
  // Screen readers get the characters one by one ("4 8 2 1"), not "four thousand eight hundred twenty-one".
  return (
    <span className={cn("m-tnum font-display leading-none font-semibold whitespace-nowrap text-ink", cls, className)}>
      <span aria-hidden="true">{code}</span>
      <span className="sr-only">{Array.from(code).join(" ")}</span>
    </span>
  );
}

export function Kbd({ children }: { readonly children: string }) {
  return <kbd className="rounded-[6px] border border-line bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium text-ink-subtle shadow-[inset_0_-1px_0_var(--m-line)]">{children}</kbd>;
}
