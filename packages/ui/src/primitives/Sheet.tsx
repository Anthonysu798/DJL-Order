// Dialog and side sheet on Radix Dialog: focus trap, Esc, focus returns to what opened it (07 §9.3). Radix only does
// that for its own Trigger, and sheets here are opened from state, so the opener is remembered. `tone` gives a dialog
// that reports a result a red or green head; a dialog opened over another pushes it back (styles/messages.css).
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
  readonly side?: "right" | "center";
  readonly tone?: "plain" | "success" | "danger";
  /** Leave out (or null) when the title and description say it all. */
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
}

const SIDE = {
  right: "inset-y-2 right-2 w-[calc(100%-16px)] max-w-[480px] data-[state=open]:animate-[m-slide_420ms_var(--ease-spring)]",
  center: "top-1/2 left-1/2 max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 data-[state=open]:animate-[m-pop_380ms_var(--ease-spring)]",
} as const;

function Head({ title, description, closeLabel, tone }: Pick<SheetProps, "title" | "description" | "closeLabel"> & { readonly tone: NonNullable<SheetProps["tone"]> }) {
  const verdict = tone !== "plain";
  return (
    <header className={cx("flex justify-between gap-4 px-6", verdict ? cx("m-verdict items-start pt-6 pb-7", tone === "danger" ? "m-red" : "m-green") : "items-start pt-5 pb-3")}>
      <div className="min-w-0">
        {verdict ? <span className="m-sign mb-4 grid size-14 place-items-center rounded-full bg-white/18"><Icon icon={tone === "danger" ? AlertIcon : CheckCircleIcon} size={30} /></span> : null}
        <Dialog.Title className={cx("font-display leading-tight font-medium tracking-[-0.01em]", verdict ? "text-[28px]" : "text-[24px] text-ink")}>{title}</Dialog.Title>
        {description ? <Dialog.Description className={cx("mt-1 text-[15px]", verdict ? "opacity-95" : "text-ink-subtle")}>{description}</Dialog.Description> : null}
      </div>
      <Dialog.Close aria-label={closeLabel}
        className={cx("m-press -mr-2 grid size-11 shrink-0 place-items-center rounded-full", verdict ? "hover:bg-white/15 focus-visible:outline-white" : "-mt-1 bg-sunken text-ink-muted hover:text-ink")}>
        <Icon icon={CloseIcon} />
      </Dialog.Close>
    </header>
  );
}

export function Sheet({ open, onOpenChange, title, description, closeLabel, side = "right", tone = "plain", children, footer }: SheetProps) {
  const opener = useRef<Element | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgb(11_12_15/0.5)] backdrop-blur-[3px] data-[state=open]:animate-[m-fade_240ms_linear]" />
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
          className={cx("m-sheet fixed z-50 flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-pop outline-none", SIDE[side])}
        >
          <Head title={title} description={description} closeLabel={closeLabel} tone={tone} />
          {children ? <div className={cx("min-h-0 flex-1 overflow-y-auto px-6 pb-6", tone === "plain" ? "pt-2" : "pt-5")}>{children}</div> : null}
          {footer ? <footer className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</footer> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
