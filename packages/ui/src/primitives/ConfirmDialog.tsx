// "Are you sure" for something that cannot be taken back (shadcn/ui AlertDialog on Radix): it names the thing, the safe
// answer has the focus, and a click beside it does nothing. The caller closes it, because the action may take a moment.
"use client";
import { AlertDialog } from "radix-ui";
import { useRef, type ReactNode } from "react";
import { Button } from "./Button.tsx";

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  readonly body: ReactNode;
  /** A question to answer first, or why it did not work. */
  readonly children?: ReactNode;
  readonly keepLabel: string;
  readonly actionLabel: string;
  /** "primary" when the action is what most people came for and takes nothing away. */
  readonly action?: "danger" | "primary";
  readonly busy?: boolean;
  readonly onAction: () => void;
}

export function ConfirmDialog({ open, onOpenChange, title, body, children, keepLabel, actionLabel, action = "danger", busy = false, onAction }: ConfirmDialogProps) {
  const opener = useRef<Element | null>(null);
  return (
    <AlertDialog.Root open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-[rgb(11_12_15/0.5)] data-[state=open]:animate-[m-fade_150ms_linear]" />
        <AlertDialog.Content
          onOpenAutoFocus={() => { opener.current = document.activeElement; }}
          onCloseAutoFocus={(e) => {
            const back = opener.current;
            if (!(back instanceof HTMLElement) || !back.isConnected) return;
            e.preventDefault();
            back.focus();
          }}
          className="m-plain fixed top-1/2 left-1/2 z-50 w-[calc(100%-32px)] max-h-[calc(100dvh-32px)] max-w-[420px] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-line p-6 shadow-pop outline-none data-[state=open]:animate-[m-fade_150ms_linear]"
        >
          <AlertDialog.Title className="m-tnum text-lg leading-6 font-medium text-balance text-ink">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-[15px] text-ink-muted">{body}</AlertDialog.Description>
          {children ? <div className="mt-5">{children}</div> : null}
          <div className="mt-6 flex flex-col-reverse gap-2 min-[420px]:flex-row min-[420px]:justify-end">
            <AlertDialog.Cancel asChild><Button shape="key" disabled={busy}>{keepLabel}</Button></AlertDialog.Cancel>
            <Button shape="key" variant={action} busy={busy} onClick={onAction}>{actionLabel}</Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
