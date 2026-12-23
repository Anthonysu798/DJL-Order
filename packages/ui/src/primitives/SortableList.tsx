// A list people put in order: drag by the handle, or use the up/down buttons (keyboard, touch, screen reader).
"use client";
import { useT } from "@maple/i18n";
import { Reorder, useDragControls, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { ChevronDownIcon, ChevronUpIcon, DragIcon, Icon, type IconGlyph } from "../icons/index.ts";
import { cn } from "./cx.ts";

export interface SortableEntry { readonly id: string; readonly name: string }

export interface SortableListProps<T extends SortableEntry> {
  readonly entries: readonly T[];
  readonly onOrder: (ids: string[]) => void;
  readonly label: string;
  /** What a row shows; its name when left out. */
  readonly render?: (entry: T) => ReactNode;
}

const control = "grid size-11 shrink-0 place-items-center rounded-sm text-ink-muted transition-colors hover:bg-sunken hover:text-ink aria-disabled:opacity-35 aria-disabled:hover:bg-transparent";

export function SortableList<T extends SortableEntry>({ entries, onOrder, label, render }: SortableListProps<T>) {
  const t = useT();
  const [said, setSaid] = useState("");
  const ids = entries.map((e) => e.id);
  const move = (entry: T, by: -1 | 1) => {
    const from = ids.indexOf(entry.id);
    const to = from + by;
    if (to < 0 || to >= ids.length) return;
    const next = ids.filter((id) => id !== entry.id);
    next.splice(to, 0, entry.id);
    onOrder(next);
    setSaid(t("common.order.place", { name: entry.name, position: to + 1, quantity: ids.length }));
  };
  return (
    <>
      <Reorder.Group axis="y" values={ids} onReorder={onOrder} aria-label={label} className="divide-y divide-line rounded-sm border border-line bg-surface">
        {entries.map((e, i) => (
          <Row key={e.id} entry={e} first={i === 0} last={i === entries.length - 1} onMove={(by) => move(e, by)}>
            {render ? render(e) : <span className="block truncate text-[15px] text-ink">{e.name}</span>}
          </Row>
        ))}
      </Reorder.Group>
      <p role="status" className="sr-only">{said}</p>
    </>
  );
}

function Row({ entry, first, last, onMove, children }: {
  readonly entry: SortableEntry; readonly first: boolean; readonly last: boolean; readonly onMove: (by: -1 | 1) => void; readonly children: ReactNode;
}) {
  const t = useT();
  const drag = useDragControls();
  const reduce = useReducedMotion();
  return (
    <Reorder.Item value={entry.id} dragListener={false} dragControls={drag} transition={reduce ? { duration: 0 } : { type: "tween", duration: 0.18 }}
      className="relative flex min-h-12 items-center bg-surface first:rounded-t-sm last:rounded-b-sm">
      <span aria-hidden onPointerDown={(e) => drag.start(e)} className="grid size-11 shrink-0 cursor-grab touch-none place-items-center text-ink-subtle active:cursor-grabbing"><Icon icon={DragIcon} size={16} /></span>
      <div className="min-w-0 flex-1 py-2">{children}</div>
      <MoveButton icon={ChevronUpIcon} label={t("common.order.up", { name: entry.name })} off={first} onClick={() => onMove(-1)} />
      <MoveButton icon={ChevronDownIcon} label={t("common.order.down", { name: entry.name })} off={last} onClick={() => onMove(1)} />
    </Reorder.Item>
  );
}

/** aria-disabled, not disabled: an entry that reaches the end keeps the keyboard focus on its button. */
function MoveButton({ icon, label, off, onClick }: { readonly icon: IconGlyph; readonly label: string; readonly off: boolean; readonly onClick: () => void }) {
  return <button type="button" aria-label={label} aria-disabled={off || undefined} onClick={off ? undefined : onClick} className={cn(control)}><Icon icon={icon} size={16} /></button>;
}
