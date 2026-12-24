// What is open in the navigation: a drop-down panel (hover, click or keyboard), the phone menu, or the languages. One at a time.
"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { PanelKey } from "./links.ts";

const LEAVE_MS = 180;
export type Slide = "none" | "left" | "right";
type Sheet = "phone" | "languages" | null;
const links = () => [...document.querySelectorAll<HTMLAnchorElement>("#nv-pop a")];

export function useNavMenus() {
  const [panel, setPanel] = useState<PanelKey | null>(null);
  const [closing, setClosing] = useState(false);
  const [slide, setSlide] = useState<Slide>("none");
  const [sheet, setSheet] = useState<Sheet>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined), gone = useRef<ReturnType<typeof setTimeout>>(undefined), open = useRef<PanelKey | null>(null);

  const show = useCallback((k: PanelKey) => {
    clearTimeout(wait.current); clearTimeout(gone.current);
    const was = open.current;
    open.current = k;
    setSlide(!was || was === k ? "none" : k === "owners" ? "right" : "left"); setPanel(k); setClosing(false); setSheet(null);
  }, []);
  const hide = useCallback(() => {
    clearTimeout(wait.current); clearTimeout(gone.current);
    if (!open.current) return;
    open.current = null; setClosing(true);
    gone.current = setTimeout(() => { setPanel(null); setClosing(false); }, LEAVE_MS);
  }, []);
  const stay = useCallback(() => { clearTimeout(wait.current); }, []);
  const leave = useCallback(() => { clearTimeout(wait.current); wait.current = setTimeout(hide, LEAVE_MS); }, [hide]);
  const toggle = useCallback((which: Exclude<Sheet, null>) => { hide(); setSheet((now) => (now === which ? null : which)); }, [hide]);
  const closeSheet = useCallback(() => { setSheet(null); }, []);

  useEffect(() => {
    const away = (e: PointerEvent) => { if (!(e.target instanceof Element && e.target.closest(".nv"))) { hide(); setSheet(null); } };
    document.addEventListener("pointerdown", away);
    return () => { document.removeEventListener("pointerdown", away); clearTimeout(wait.current); clearTimeout(gone.current); };
  }, [hide]);

  return { panel, closing, slide, sheet, show, hide, stay, leave, toggle, closeSheet };
}
export type NavMenus = ReturnType<typeof useNavMenus>;

/** A key pressed on a panel's button: down goes into the panel, left and right to the other button. */
export function triggerKeys(e: KeyboardEvent, k: PanelKey, show: (k: PanelKey) => void): void {
  if (e.key === "ArrowDown") { e.preventDefault(); show(k); setTimeout(() => { links()[0]?.focus(); }, 40); }
  const to = e.key === "ArrowRight" ? "owners" : e.key === "ArrowLeft" ? "how" : null;
  const next = to && document.querySelector<HTMLButtonElement>(`[data-nv="${to}"]`);
  if (to && next) { e.preventDefault(); next.focus(); show(to); }
}
/** Up and down walk through the links of the open panel. */
export function panelKeys(e: KeyboardEvent): void {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const all = links(), at = all.findIndex((a) => a === document.activeElement);
  all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
}
/** A click from the keyboard closes an open panel; a tap or a mouse click always opens it, since hovering already has. */
export const fromKeyboard = (e: MouseEvent) => e.detail === 0;
