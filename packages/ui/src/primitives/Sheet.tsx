// Dialog and side sheet on Radix Dialog: focus trap, Esc, focus returns to what opened it (07 §9.3). Radix only does
// that for its own Trigger, and sheets here are opened from state, so the opener is remembered.
"use client";
import { Dialog } from "radix-ui";
import { useRef, type ReactNode } from "react";
import { CloseIcon, Icon } from "../icons/index.ts";
import { cn as cx } from "./cx.ts";

export interface SheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly closeLabel: string;
  readonly side?: "right" | "center";
  /** Leave out (or null) when the title and description say it all. */
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
}

export function Sheet({ open, onOpenChange, title, description, closeLabel, side = "right", children, footer }: SheetProps) {
  const opener = useRef<Element | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgb(19_21_19/0.36)] data-[state=open]:animate-[m-fade_200ms_var(--ease-out)]" />
        <Dialog.Content
          onOpenAutoFocus={() => { opener.current = document.activeElement; }}
          onCloseAutoFocus={(e) => {
            const back = opener.current;
            if (!(back instanceof HTMLElement) || !back.isConnected) return;
            e.preventDefault();
            back.focus();
          }}
          className={cx(
            "fixed z-50 flex flex-col bg-surface shadow-pop outline-none",
            side === "right"
              ? "inset-y-2 right-2 w-[calc(100%-16px)] max-w-[480px] rounded-lg border border-line data-[state=open]:animate-[m-slide_260ms_var(--ease-out)]"
              : "top-1/2 left-1/2 max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line data-[state=open]:animate-[m-pop_200ms_var(--ease-out)]",
          )}
        >
          <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
            <div>
              <Dialog.Title className="font-display text-[22px] leading-tight font-medium tracking-[-0.01em] text-ink">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-0.5 text-sm text-ink-subtle">{description}</Dialog.Description> : null}
            </div>
            <Dialog.Close className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-sm text-ink-muted transition-colors hover:bg-accent-wash hover:text-ink" aria-label={closeLabel}>
              <Icon icon={CloseIcon} />
            </Dialog.Close>
          </header>
          {children ? <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-6">{children}</div> : null}
          {footer ? <footer className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</footer> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
