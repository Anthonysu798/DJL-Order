// Ranked horizontal bars, one hue, largest first (dataviz part-to-whole guidance): name, bar, quantity per row.
"use client";
export function TopItems({ items }: { readonly items: ReadonlyArray<{ readonly name: string; readonly quantity: number }> }) {
  const max = Math.max(1, ...items.map((i) => i.quantity));
  return (
    <ol className="flex flex-col gap-3">
      {items.map((it) => (
        <li key={it.name} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
          <span className="truncate text-ink">{it.name}</span>
          <span className="m-tnum font-display font-medium text-ink">{it.quantity}</span>
          <span aria-hidden className="col-span-2 h-1.5 rounded-full bg-sunken">
            <span className="block h-full rounded-full bg-series-1" style={{ width: `${(it.quantity / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}
