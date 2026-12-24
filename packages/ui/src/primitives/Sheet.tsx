// Dialog and side sheet on Radix Dialog: focus trap, Esc, focus returns to what opened it (07 §9.3). Radix only does
// that for its own Trigger, and sheets here are opened from state, so the opener is remembered. `tone` gives a dialog
// that reports a result a red or green head; a dialog opened over another pushes it back (styles/messages.css). `plain`
// is the look of the customer site: flat, a side sheet the full height of the screen, no bounce.
"use client";
import { Dialog } from "radix-ui";
import { useRef, type ReactNode } from "react";
import { AlertIcon, CheckCircleIcon, CloseIcon, Icon } from "../icons/index.ts";
import { cn as cx } from "./cx.ts";

export interface SheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly closeLabel: string;
  /** A request of this sheet is on its way: Esc, a click beside it and the X wait for the answer, so nobody misses that it failed. */
  readonly busy?: boolean;
  readonly side?: "right" | "center";
  readonly tone?: "plain" | "success" | "danger";
  readonly plain?: boolean;
  /** Leave out (or null) when the title and description say it all. */
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
}

const SIDE = {
  right: "inset-y-2 right-2 w-[calc(100%-16px)] max-w-[480px] data-[state=open]:animate-[m-slide_420ms_var(--ease-spring)]",
  center: "top-1/2 left-1/2 max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 data-[state=open]:animate-[m-pop_380ms_var(--ease-spring)]",
} as const;
const PLAIN_SIDE = {
  right: "inset-y-0 right-0 w-full max-w-[480px] sm:border-l",
  center: "top-1/2 left-1/2 max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-lg border",
} as const;

type HeadProps = Pick<SheetProps, "title" | "description" | "closeLabel" | "busy">;

function PlainHead({ title, description, closeLabel, busy }: HeadProps) {
  return (
    <header className="flex shrink-0 items-start justify-between gap-4 px-4 pt-5 pb-3 sm:px-6">
      <div className="min-w-0">
        <Dialog.Title className="text-2xl leading-8 font-bold tracking-[-0.01em] text-balance break-words text-ink">{title}</Dialog.Title>
        {description ? <Dialog.Description className="mt-1 text-[15px] text-ink-subtle">{description}</Dialog.Description> : null}
      </div>
      <Dialog.Close aria-label={closeLabel} disabled={busy} className="-mt-2 -mr-3 grid size-11 shrink-0 place-items-center rounded-sm text-ink-muted transition-colors duration-150 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-40">
        <Icon icon={CloseIcon} />
      </Dialog.Close>
    </header>
  );
}

function Head({ title, description, closeLabel, busy, tone }: HeadProps & { readonly tone: NonNullable<SheetProps["tone"]> }) {
  const verdict = tone !== "plain";
  return (
    <header className={cx("flex shrink-0 justify-between gap-4 px-6", verdict ? cx("m-verdict items-start pt-6 pb-7", tone === "danger" ? "m-red" : "m-green") : "items-start pt-5 pb-3")}>
      <div className="min-w-0">
        {verdict ? <span className="m-sign mb-4 grid size-14 place-items-center rounded-full bg-white/18"><Icon icon={tone === "danger" ? AlertIcon : CheckCircleIcon} size={30} /></span> : null}
        <Dialog.Title className={cx("font-display leading-tight font-medium tracking-[-0.01em]", verdict ? "text-[28px]" : "text-[24px] text-ink")}>{title}</Dialog.Title>
        {description ? <Dialog.Description className={cx("mt-1 text-[15px]", verdict ? "opacity-95" : "text-ink-subtle")}>{description}</Dialog.Description> : null}
      </div>
      <Dialog.Close aria-label={closeLabel} disabled={busy}
        className={cx("m-press -mr-2 grid size-11 shrink-0 place-items-center rounded-full disabled:pointer-events-none disabled:opacity-40", verdict ? "hover:bg-white/15 focus-visible:outline-white" : "-mt-1 bg-sunken text-ink-muted hover:text-ink")}>
        <Icon icon={CloseIcon} />
      </Dialog.Close>
    </header>
  );
}

export function Sheet({ open, onOpenChange, title, description, closeLabel, side = "right", tone = "plain", plain = false, busy = false, children, footer }: SheetProps) {
  const opener = useRef<Element | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (next || !busy) onOpenChange(next); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={cx("fixed inset-0 z-40 bg-[rgb(11_12_15/0.5)]", plain ? "data-[state=open]:animate-[m-fade_150ms_linear]" : "backdrop-blur-[3px] data-[state=open]:animate-[m-fade_240ms_linear]")} />
        <Dialog.Content
          // A message lies over the dialog; closing it must not close the dialog too.
          onInteractOutside={(e) => { if (e.target instanceof Element && e.target.closest(".m-toasts")) e.preventDefault(); }}
          onOpenAutoFocus={() => { opener.current = document.activeElement; }}
          onCloseAutoFocus={(e) => {
            const back = opener.current;
            if (!(back instanceof HTMLElement) || !back.isConnected) return;
            e.preventDefault();
            back.focus();
          }}
          className={cx("fixed z-50 flex flex-col overflow-hidden border-line bg-surface shadow-pop outline-none",
            plain ? cx("m-plain data-[state=open]:animate-[m-fade_150ms_linear]", PLAIN_SIDE[side]) : cx("m-sheet rounded-lg border", SIDE[side]))}
        >
          {plain ? <PlainHead title={title} description={description} closeLabel={closeLabel} busy={busy} /> : <Head title={title} description={description} closeLabel={closeLabel} busy={busy} tone={tone} />}
          {children ? <div className={cx("min-h-0 flex-1 overflow-y-auto pb-6", plain ? "px-4 sm:px-6" : "px-6", tone === "plain" ? "pt-2" : "pt-5")}>{children}</div> : null}
          {footer ? <footer className={cx("flex shrink-0 justify-end gap-2 border-t border-line pt-4", plain ? "px-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6" : "px-6 pb-4")}>{footer}</footer> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
