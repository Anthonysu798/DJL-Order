// The frame of the dish sheet (the design's .veil > .sheet): from the right on a wide screen, from the bottom on a phone,
// with the part that scrolls above a foot that stays. Radix Dialog does the focus trap and Esc; the dish that opened it
// gets the focus back, as in @maple/ui Sheet. It is drawn in a portal, outside the page's .cx root, so the veil carries
// `cx` itself and the kit's classes work inside it.
"use client";
import { Cancel01Icon, Icon } from "@maple/ui";
import { Dialog } from "radix-ui";
import { useRef, type ReactNode } from "react";
import "./styles/dish.css";

interface Props {
  readonly closeLabel: string;
  /** Adding is on its way: Esc, a click beside the sheet and the X wait for the answer, so nobody misses that it failed. */
  readonly busy: boolean;
  /** True when a DishAbout is among the children: the dialog is then described by it. */
  readonly described: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Stays at the bottom while the rest scrolls. */
  readonly footer?: ReactNode;
}

export function DishDialog({ closeLabel, busy, described, onClose, children, footer }: Props) {
  const opener = useRef<Element | null>(null);
  return (
    <Dialog.Root open onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="cx dish-veil">
          <div className="dish-veil-in">
            <Dialog.Content
              className="dish-sheet"
              // Without a description there is nothing to point at (and Radix would warn about the missing one).
              {...(described ? {} : { "aria-describedby": undefined })}
              // A message lies over the sheet; closing it must not close the sheet too.
              onInteractOutside={(e) => { if (e.target instanceof Element && e.target.closest(".m-toasts")) e.preventDefault(); }}
              onOpenAutoFocus={() => { opener.current = document.activeElement; }}
              onCloseAutoFocus={(e) => {
                const back = opener.current;
                if (!(back instanceof HTMLElement) || !back.isConnected) return;
                e.preventDefault();
                back.focus();
              }}
            >
              <Dialog.Close className="rnd press dish-close" aria-label={closeLabel} disabled={busy}><Icon icon={Cancel01Icon} size={20} className="i" /></Dialog.Close>
              <div className="dish-b">{children}</div>
              {footer ? <div className="dish-f">{footer}</div> : null}
            </Dialog.Content>
          </div>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The dish's name: the dialog's title. */
export function DishTitle({ children }: { readonly children: ReactNode }) {
  return <Dialog.Title asChild><h2 className="dish-name">{children}</h2></Dialog.Title>;
}

/** What the dish is, in the restaurant's words: the dialog's description. */
export function DishAbout({ children }: { readonly children: ReactNode }) {
  return <Dialog.Description asChild><p className="dish-desc">{children}</p></Dialog.Description>;
}
