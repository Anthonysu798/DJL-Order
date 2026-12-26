// The small pixel shopping bag of the approved design (a custom mark, not an icon of the set). With `hop` it jumps once
// and a tick shows inside it for a moment: a dish just landed in the order. Give `hop` a new number to play it again.
const BAG: readonly (readonly [number, number])[] = [
  [4, 1], [5, 1], [6, 1], [7, 1], [3, 2], [8, 2],
  [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 3], [8, 3], [9, 3], [10, 3],
  [1, 4], [10, 4], [1, 5], [3, 5], [4, 5], [7, 5], [8, 5], [10, 5], [1, 6], [10, 6], [1, 7], [10, 7], [1, 8], [10, 8], [1, 9], [10, 9],
  [1, 10], [2, 10], [3, 10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10], [10, 10],
];
const TICK: readonly (readonly [number, number])[] = [[3, 7], [4, 8], [5, 9], [6, 8], [7, 7], [8, 6]];

export function PixelBag({ hop }: { readonly hop?: number | null }) {
  return (
    <svg key={hop ?? 0} className={hop ? "bag-px hop" : "bag-px"} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      {BAG.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} />)}
      {TICK.map(([x, y]) => <rect key={`${x}-${y}`} className="pc" x={x} y={y} width={1} height={1} />)}
    </svg>
  );
}
