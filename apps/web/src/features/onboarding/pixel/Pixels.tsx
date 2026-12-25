// Draws a pixel grid as SVG: one rect for each run of the same colour in a row. Decoration only, so always aria-hidden.
import type { ReactNode } from "react";
import { CARS, CREW, FOOD, RIDE, STAND, type FoodKind, type Grid, type Sprite } from "./sprites.ts";

const INK: Readonly<Record<string, string>> = { Y: "#ffd02e", K: "#0c0b0a", O: "#0c0b0a", W: "#ffffff", G: "#8d8a86" };

function Cells({ grid }: { readonly grid: Grid }) {
  const out: ReactNode[] = [];
  grid.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      const cell = row[c] ?? ".";
      let end = c + 1;
      while (end < row.length && row[end] === cell) end++;
      const fill = INK[cell];
      if (fill) out.push(<rect key={`${r}-${c}`} x={c} y={r} width={end - c} height={1} fill={fill} />);
      c = end;
    }
  });
  return <>{out}</>;
}

/** One character: its two steps take turns, and now and then it blinks. `nth` keeps neighbours out of step. */
function Figure({ sprite, x, nth }: { readonly sprite: Sprite; readonly x: number; readonly nth: number }) {
  const lag = { animationDelay: `${nth * -170}ms` };
  return (
    <g transform={`translate(${x} 0)`}>
      <g className="px-a" style={lag}><Cells grid={sprite.steps[0]} /></g>
      <g className="px-b" style={lag}><Cells grid={sprite.steps[1]} /></g>
      <g className="px-blink" style={{ animationDelay: `${nth * -1300}ms` }}>
        {sprite.eyes.map((eye) => <rect key={eye} x={eye} y={sprite.eyeRow} width={2} height={1} fill={INK["Y"]} />)}
        {sprite.eyes.map((eye) => <rect key={eye} x={eye} y={sprite.eyeRow + 1} width={2} height={1} fill={INK["K"]} />)}
      </g>
    </g>
  );
}

interface ArtProps { readonly size?: number; readonly className?: string }

function Art({ w, h, size, className, children }: { readonly w: number; readonly h: number; readonly size: number; readonly className: string | undefined; readonly children: ReactNode }) {
  return <svg className={`px ${className ?? ""}`} viewBox={`0 0 ${w} ${h}`} width={w * size} height={h * size} shapeRendering="crispEdges" aria-hidden focusable="false">{children}</svg>;
}

/** D, J and L on their feet, side by side. */
export function Crew({ size = 2, className }: ArtProps) {
  return <Art w={STAND.w * CREW.length} h={STAND.h} size={size} className={className}>{CREW.map((s, i) => <Figure key={i} sprite={s} x={i * STAND.w} nth={i} />)}</Art>;
}

/** One letter in its car: `who` is 0 for D, 1 for J, 2 for L. */
export function Car({ who = 0, size = 2, className }: ArtProps & { readonly who?: 0 | 1 | 2 }) {
  const sprite = CARS[who];
  return sprite ? <Art w={RIDE.w} h={RIDE.h} size={size} className={className}><Figure sprite={sprite} x={0} nth={who} /></Art> : null;
}

/** The three cars in a row, L leading, so the road reads D J L from the left. */
export function Convoy({ size = 2, className }: ArtProps) {
  return <Art w={RIDE.w * CARS.length} h={RIDE.h} size={size} className={className}>{CARS.map((s, i) => <Figure key={i} sprite={s} x={i * RIDE.w} nth={i} />)}</Art>;
}

export function Food({ kind, size = 2, className }: ArtProps & { readonly kind: FoodKind }) {
  const grid = FOOD[kind];
  return <Art w={grid[0]?.length ?? 0} h={grid.length} size={size} className={className}><Cells grid={grid} /></Art>;
}
