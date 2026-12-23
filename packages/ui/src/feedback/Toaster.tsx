// The stack of messages in the corner: red for a mistake, green for done, dark for news. Three show at once, lying on top
// of each other; pointing at them or tabbing in fans them out and stops the clock.
"use client";
import { useT } from "@maple/i18n";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AlertIcon, CheckCircleIcon, CloseIcon, Icon, InfoIcon, type IconGlyph } from "../icons/index.ts";
import { cn } from "../primitives/index.ts";
import { dismissToast, TOAST_MS, toastStore, type ToastItem, type ToastTone } from "./toastStore.ts";

const LOOK: Record<ToastTone, { cls: string; icon: IconGlyph }> = {
  success: { cls: "m-green", icon: CheckCircleIcon },
  danger: { cls: "m-red", icon: AlertIcon },
  info: { cls: "m-night border", icon: InfoIcon },
};
const SHOWN = 3;
const GAP = 10;

function Toast({ item, index, y, open, onHeight }: { readonly item: ToastItem; readonly index: number; readonly y: number; readonly open: boolean; readonly onHeight: (id: number, height: number) => void }) {
  const t = useT();
  const ref = useRef<HTMLLIElement>(null);
  const left = useRef(TOAST_MS);
  const timed = item.tone !== "danger" && !item.action;
  useEffect(() => { if (ref.current) onHeight(item.id, ref.current.offsetHeight); }, [item.id, onHeight]);
  useEffect(() => {
    if (!timed || open) return;
    const from = Date.now();
    const timer = setTimeout(() => dismissToast(item.id), left.current);
    return () => { clearTimeout(timer); left.current = Math.max(800, left.current - (Date.now() - from)); };
  }, [timed, open, item.id]);
  const look = LOOK[item.tone];
  return (
    <li ref={ref} data-leaving={item.leaving || undefined} data-hidden={index >= SHOWN || undefined}
      className={cn("m-toast", look.cls)} style={{ "--i": Math.min(index, SHOWN), "--y": y, "--t": `${TOAST_MS}ms` } as React.CSSProperties}>
      <div role={item.tone === "danger" ? "alert" : "status"} className="flex items-start gap-3 py-3.5 pr-2 pl-4">
        <span className="m-sign mt-0.5 shrink-0"><Icon icon={look.icon} size={22} strokeWidth={1.8} /></span>
        <div className="min-w-0 flex-1 py-0.5">
          <p className="text-[15px] leading-snug font-medium">{item.title}</p>
          {item.body ? <p className="mt-0.5 text-sm leading-snug opacity-90">{item.body}</p> : null}
          {item.action ? (
            <button type="button" onClick={() => { item.action?.run(); dismissToast(item.id); }}
              className="m-press mt-2 inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-medium text-[#15161b] focus-visible:outline-white">{item.action.label}</button>
          ) : null}
        </div>
        <button type="button" onClick={() => dismissToast(item.id)} aria-label={t("common.actions.close")}
          className="-my-1 grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-white/15 focus-visible:-outline-offset-2 focus-visible:outline-white">
          <Icon icon={CloseIcon} size={18} />
        </button>
      </div>
      {timed ? <span aria-hidden className="m-toast-time" /> : null}
    </li>
  );
}

export function Toaster() {
  const t = useT();
  const items = useSyncExternalStore(toastStore.subscribe, toastStore.read, toastStore.readOnServer);
  const [open, setOpen] = useState(false);
  const [heights, setHeights] = useState<ReadonlyMap<number, number>>(new Map());
  const keep = useRef((id: number, height: number) => setHeights((h) => new Map(h).set(id, height))).current;
  const offsets: number[] = [];
  let total = 0;
  for (const i of items.slice(0, SHOWN)) { offsets.push(total); total += (heights.get(i.id) ?? 72) + GAP; }
  const isOpen = open && items.length > 0;
  return (
    // aria-live keeps the stack readable while a dialog hides the rest of the page.
    <section aria-label={t("common.messages")} className="m-toasts" aria-live="polite" data-open={isOpen}
      onPointerEnter={() => setOpen(true)} onPointerLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>
      <ol className="relative" style={{ height: isOpen ? total : 0, pointerEvents: isOpen ? "auto" : undefined }}>
        {items.map((item, index) => <Toast key={item.id} item={item} index={index} y={offsets[index] ?? total} open={isOpen} onHeight={keep} />)}
      </ol>
    </section>
  );
}
