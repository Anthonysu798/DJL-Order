// Shared hover/focus cursor for charts: pointer snaps to the nearest index; arrow keys move it; Esc clears.
"use client";
import { useCallback, useState, type KeyboardEvent, type PointerEvent } from "react";

export interface ChartCursor {
  readonly index: number | null;
  readonly bind: {
    readonly tabIndex: 0;
    readonly onPointerMove: (e: PointerEvent<SVGSVGElement>) => void;
    readonly onPointerLeave: () => void;
    readonly onKeyDown: (e: KeyboardEvent<SVGSVGElement>) => void;
    readonly onBlur: () => void;
    readonly onFocus: () => void;
  };
}

/** `xOf(i)` gives the x centre of point i in viewBox units; `width` is the viewBox width. */
export function useChartCursor(count: number, xOf: (i: number) => number, width: number): ChartCursor {
  const [index, setIndex] = useState<number | null>(null);
  const nearest = useCallback((x: number) => {
    let best = 0;
    for (let i = 1; i < count; i++) if (Math.abs(xOf(i) - x) < Math.abs(xOf(best) - x)) best = i;
    return best;
  }, [count, xOf]);

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0 || count === 0) return;
    setIndex(nearest(((e.clientX - box.left) / box.width) * width));
  };
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (count === 0) return;
    const step = { ArrowRight: 1, ArrowLeft: -1, Home: -count, End: count } as Record<string, number>;
    if (e.key === "Escape") { setIndex(null); return; }
    const d = step[e.key];
    if (d === undefined) return;
    e.preventDefault();
    setIndex((i) => Math.min(count - 1, Math.max(0, (i ?? (d > 0 ? -1 : count)) + d)));
  };
  return {
    index,
    bind: {
      tabIndex: 0, onPointerMove, onKeyDown,
      onPointerLeave: () => setIndex(null),
      onBlur: () => setIndex(null),
      onFocus: () => setIndex((i) => i ?? count - 1),
    },
  };
}
