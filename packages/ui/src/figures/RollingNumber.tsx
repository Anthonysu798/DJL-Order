// A figure whose digits roll into place, like the counter on a till, on first sight and whenever it changes. The digits
// are drawn by CSS (styles/figures.css), so the page's text is only ever the finished figure.
"use client";
import { useEffect, useState } from "react";
import { cn } from "../primitives/index.ts";

export function RollingNumber({ value, className }: { readonly value: string; readonly className?: string }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => { const f = requestAnimationFrame(() => setSettled(true)); return () => cancelAnimationFrame(f); }, []);
  const chars = Array.from(value);
  return (
    <span className={cn("m-roll", className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden className="m-roll-row" data-settled={settled || undefined}>
        {chars.map((c, i) => /[0-9]/.test(c)
          // Counted from the right, so the ones stay the ones when a figure grows from 9 to 10.
          ? <span key={`d${chars.length - i}`} className="m-roll-digit" style={{ "--d": Number(c), "--n": i } as React.CSSProperties} />
          : <span key={`c${chars.length - i}`} className="m-roll-char" data-char={c} />)}
      </span>
    </span>
  );
}
