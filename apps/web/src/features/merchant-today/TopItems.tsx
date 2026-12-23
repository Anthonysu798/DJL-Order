// Ranked bars, largest first and brightest: the name lies on its own bar, the quantity on a chip at the end.
"use client";
export function TopItems({ items }: { readonly items: ReadonlyArray<{ readonly name: string; readonly quantity: number }> }) {
  const max = Math.max(1, ...items.map((i) => i.quantity));
  return (
    <ol className="flex flex-col gap-2">
      {items.map((it, i) => (
        <li key={it.name} className="m-hatch relative isolate flex min-h-12 items-center justify-between gap-3 overflow-hidden rounded-md bg-sunken px-4 text-[15px]">
          <span aria-hidden className={`m-grow-x absolute inset-y-0 left-0 -z-10 rounded-md ${i === 0 ? "m-heat-x" : "bg-accent-wash"}`} style={{ width: `${(it.quantity / max) * 100}%`, animationDelay: `${i * 60}ms` }} />
          <span className={`truncate font-medium ${i === 0 ? "text-on-ember" : "text-ink"}`}>{it.name}</span>
          <span className="m-figure shrink-0 rounded-full bg-surface px-2.5 py-1 text-[20px] text-ink">{it.quantity}</span>
        </li>
      ))}
    </ol>
  );
}
