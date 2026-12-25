// A dish photo (specs/02 §5.1a, CAT-016): drop one, paste one or choose a file. It shows at once from the person's own
// copy while it uploads; the server answers with the address of a cleaned copy, which joins the draft on Save.
// The drop area is the label of a real file input, so the keyboard and a screen reader reach it like any field.
// Layout after 21st.dev "File Upload with Preview" (ephraimduncan) and "Dropzone" (GooseUI), in our own tokens.
"use client";
import { MENU_IMAGE_MAX_BYTES, MENU_IMAGE_TYPES } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { Button, cx, Icon, PhotoIcon, UploadIcon } from "@maple/ui";
import { useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { ApiFailure } from "../api/index.ts";

interface Props {
  readonly value: string | null;
  /** The dish, for the picture's description. */
  readonly name: string;
  /** Where the dashboard loads a kept photo from. */
  readonly src: (url: string) => string;
  /** Sends the file and answers with the address to keep. */
  readonly onUpload: (file: File) => Promise<string>;
  readonly onChange: (url: string | null) => void;
  /** True while a photo is on its way, so the form waits with Save. */
  readonly onBusy?: (busy: boolean) => void;
}

type Problem = "wrongType" | "tooBig" | "notPhoto" | "full" | "tooMany" | "offline" | "failed";
const ACCEPT = MENU_IMAGE_TYPES.join(",");

/** Told before anything is sent: the wrong kind of file, or one the server would turn away for its size. */
export function photoProblem(file: { readonly type: string; readonly size: number }): Problem | null {
  if (!MENU_IMAGE_TYPES.some((type) => type === file.type)) return "wrongType";
  return file.size > MENU_IMAGE_MAX_BYTES ? "tooBig" : null;
}

function problemOf(error: unknown): Problem {
  if (!(error instanceof ApiFailure)) return "failed";
  if (error.code === "PAYLOAD_TOO_LARGE") return "tooBig";
  if (error.code === "RATE_LIMITED") return "tooMany";
  if (error.code === "VALIDATION_FAILED") return error.details["reason"] === "TOO_MANY_PHOTOS" ? "full" : "notPhoto";
  return error.code === "OFFLINE" ? "offline" : "failed";
}

export function PhotoField({ value, name, src, onUpload, onChange, onBusy }: Props) {
  const t = useT();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);

  async function take(file: File | undefined) {
    if (!file || busy) return;
    const refused = photoProblem(file);
    setProblem(refused);
    if (refused) return;
    setLocal(URL.createObjectURL(file));
    setBusy(true);
    onBusy?.(true);
    try {
      onChange(await onUpload(file));
    } catch (error) {
      setLocal(null); // back to the photo it had
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
      onBusy?.(false);
      if (input.current) input.current.value = ""; // the same file can be chosen again
    }
  }

  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); };
  const paste = (e: ClipboardEvent) => { const file = e.clipboardData.files[0]; if (file) { e.preventDefault(); void take(file); } };
  const remove = () => { setLocal(null); setProblem(null); onChange(null); input.current?.focus(); };
  const shown = local ?? (value === null ? null : src(value));
  const hint = `${id}-hint`;
  const status: MessageKey = busy ? "menu.photo.uploading" : over ? "menu.photo.drop" : shown ? "menu.photo.ready" : "menu.photo.add";

  return (
    <div className="flex flex-col gap-1.5" onPaste={paste}>
      <span id={`${id}-label`} className="text-sm font-medium text-ink">{t("menu.photo.label")}</span>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} data-over={over || undefined}
        className={cx("flex items-center gap-4 rounded-[18px] border-2 border-dashed p-3 transition-colors duration-150 has-[input:focus-visible]:border-ink",
          over ? "border-ink bg-accent-wash" : "border-line-strong bg-surface")}>
        <label htmlFor={id} className={cx("relative grid size-24 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-[14px]", shown ? "bg-sunken" : "m-hatch bg-sunken text-ink-subtle")}>
          {shown ? <img src={shown} alt={t("menu.photo.alt", { name: name || t("menu.editor.newItem") })} className="size-full object-cover" draggable={false} />
            : <Icon icon={over ? UploadIcon : PhotoIcon} size={26} />}
          {busy ? <span aria-hidden className="m-skeleton absolute inset-x-0 bottom-0 h-1.5 motion-reduce:animate-none" /> : null}
        </label>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-[15px] font-medium text-ink" role="status">{t(status)}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={UploadIcon} busy={busy} onClick={() => input.current?.click()}>{t(shown ? "menu.photo.replace" : "menu.photo.choose")}</Button>
            {shown && !busy ? <Button variant="ghost" size="sm" onClick={remove}>{t("menu.photo.remove")}</Button> : null}
          </div>
        </div>
        <input ref={input} id={id} type="file" accept={ACCEPT} className="sr-only" aria-labelledby={`${id}-label`} aria-describedby={hint}
          aria-invalid={problem ? true : undefined} disabled={busy} onChange={(e) => void take(e.target.files?.[0])} />
      </div>
      {problem ? <p className="m-fault" role="alert">{t(`menu.photo.problem.${problem}`)}</p> : null}
      <p id={hint} className="text-sm text-ink-subtle">{t("menu.photo.hint")} {t("menu.photo.rights")}</p>
    </div>
  );
}
