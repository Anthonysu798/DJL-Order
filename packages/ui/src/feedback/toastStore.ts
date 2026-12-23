// Short messages about something that just happened. Any client code can call `toast`; one <Toaster/> per page shows them.
export type ToastTone = "success" | "danger" | "info";

export interface ToastInput {
  readonly tone: ToastTone;
  readonly title: string;
  readonly body?: string | undefined;
  readonly action?: { readonly label: string; readonly run: () => void } | undefined;
}

export interface ToastItem extends ToastInput { readonly id: number; readonly leaving: boolean }

/** Long enough to read twice. A mistake stays until it is closed: it may be the only place that says so (WCAG 2.2.1). */
export const TOAST_MS = 6000;
export const LEAVE_MS = 260;
const KEEP = 5;

let items: readonly ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const NONE: readonly ToastItem[] = [];

function set(next: readonly ToastItem[]) {
  items = next;
  for (const l of listeners) l();
}

export const toastStore = {
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  read: () => items,
  readOnServer: () => NONE,
};

export function toast(input: ToastInput): number {
  const id = nextId++;
  // The same words again replace the old message instead of piling up.
  const rest = items.filter((i) => i.title !== input.title || i.body !== input.body);
  set([{ ...input, id, leaving: false }, ...rest].slice(0, KEEP));
  return id;
}

export function dismissToast(id: number): void {
  if (!items.some((i) => i.id === id && !i.leaving)) return;
  set(items.map((i) => (i.id === id ? { ...i, leaving: true } : i)));
  setTimeout(() => set(items.filter((i) => i.id !== id)), LEAVE_MS);
}
