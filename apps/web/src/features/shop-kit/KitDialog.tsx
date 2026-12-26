// The customer site's dialog (the design's .wb-veil / .wb-dlg): centred on a wide screen, a sheet from the bottom on a
// phone. Radix Dialog does the focus trap and Esc; the opener gets the focus back, as in @maple/ui Sheet. It is drawn in
// a portal, outside the page's .cx root, so the overlay carries `cx` itself and the kit's classes work inside it.
"use client";
import { Cancel01Icon, Icon } from "@maple/ui";
import { Dialog } from "radix-ui";
import { useRef, type ReactNode } from "react";

export interface KitDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  /** One or two sentences under the title (the design's .wb-dlg-p). */
  readonly description?: ReactNode;
  readonly closeLabel: string;
  /** A request of this dialog is on its way: Esc, a click beside it and the X wait for the answer. */
  readonly busy?: boolean;
  /** Asks before something that can't be taken back: a screen reader announces it at once, with what it says. */
  readonly confirm?: boolean;
  /** 560 px instead of 440 px, for a form. */
  readonly wide?: boolean;
  readonly children?: ReactNode;
  /** The buttons, side by side with equal width (.wb-dlg-f): pass .btn elements. */
  readonly footer?: ReactNode;
}

export function KitDialog({ open, onOpenChange, title, description, closeLabel, busy = false, confirm = false, wide = false, children, footer }: KitDialogProps) {
  const opener = useRef<Element | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (next || !busy) onOpenChange(next); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="cx wb-veil in">
          <div className="wb-veil-in">
            <Dialog.Content
              role={confirm ? "alertdialog" : "dialog"}
              className={wide ? "wb-dlg wide" : "wb-dlg"}
              // Without a description there is nothing to point at (and Radix would warn about the missing one).
              {...(description ? {} : { "aria-describedby": undefined })}
              // A message lies over the dialog; closing it must not close the dialog too.
              onInteractOutside={(e) => { if (e.target instanceof Element && e.target.closest(".m-toasts")) e.preventDefault(); }}
              onOpenAutoFocus={() => { opener.current = document.activeElement; }}
              onCloseAutoFocus={(e) => {
                const back = opener.current;
                if (!(back instanceof HTMLElement) || !back.isConnected) return;
                e.preventDefault();
                back.focus();
              }}
            >
              <div className="wb-dlg-h">
                <Dialog.Title asChild><h2>{title}</h2></Dialog.Title>
                <Dialog.Close className="rnd plate press" aria-label={closeLabel} disabled={busy}><Icon icon={Cancel01Icon} className="i" /></Dialog.Close>
              </div>
              {description ? <Dialog.Description className="wb-dlg-p">{description}</Dialog.Description> : null}
              {children ? <div className="wb-dlg-b">{children}</div> : null}
              {footer ? <div className="wb-dlg-f">{footer}</div> : null}
            </Dialog.Content>
          </div>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
