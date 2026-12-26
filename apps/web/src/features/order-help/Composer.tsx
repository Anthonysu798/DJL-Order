// The message box at the foot of the conversation. It writes the report first and answers afterwards; photos can be
// chosen, pasted or dropped while a report is being written. Enter sends where there is a real keyboard (the hint says
// so and is hidden elsewhere); Shift+Enter, a phone's return key and a half-typed Chinese word never do.
"use client";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, ArrowUp02Icon, Icon, ImageAdd02Icon } from "@maple/ui";
import { useEffect, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { MAX_WORDS, type SendProblem } from "./issueWords.ts";
import { MAX_PHOTOS, PHOTO_TYPES, type Photo, type PhotoProblem } from "./photos.ts";
import { PhotoTray } from "./PhotoTray.tsx";

export interface ComposerPhotos {
  readonly list: readonly Photo[];
  readonly problem: PhotoProblem | null;
  readonly choose: (files: readonly File[]) => void;
  readonly remove: (key: string) => void;
}

export interface ComposerProps {
  readonly id: string;
  readonly label: string;
  readonly placeholder: string;
  readonly sendLabel: string;
  readonly value: string;
  readonly busy: boolean;
  readonly box: RefObject<HTMLTextAreaElement | null>;
  /** What is missing, said under the box. */
  readonly fault: string | null;
  readonly problem: SendProblem | null;
  /** Said once an answer went. */
  readonly status?: string;
  /** Only a report carries photos. */
  readonly photos?: ComposerPhotos;
  /** A line above the box: which report this answers. */
  readonly above?: ReactNode;
  readonly onChange: (value: string) => void;
  readonly onSend: () => void;
}

/** Browsers without `field-sizing` get the same growing box, set by hand. The stylesheet caps the height. */
function useGrowingBox(box: RefObject<HTMLTextAreaElement | null>, value: string) {
  useEffect(() => {
    const el = box.current;
    if (!el || (typeof CSS !== "undefined" && CSS.supports("field-sizing", "content"))) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [box, value]);
}

const realKeyboard = (): boolean => window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const carriesFiles = (e: DragEvent): boolean => [...e.dataTransfer.types].includes("Files");

function Fault({ id, soft, children }: { readonly id?: string; readonly soft?: boolean; readonly children: ReactNode }) {
  return <p id={id} role="alert" className={soft ? "hc-err soft" : "hc-err"}><Icon icon={AlertCircleIcon} className="i s" /><span>{children}</span></p>;
}

function Keys() {
  const t = useT();
  return (
    <span className="hc-keys">
      <kbd>{t("helpChat.composer.enter")}</kbd> {t("helpChat.composer.sends")} · <kbd>{t("helpChat.composer.shift")}</kbd> <kbd>{t("helpChat.composer.enter")}</kbd> {t("helpChat.composer.line")}
    </span>
  );
}

function AddPhotos({ id, busy, photos }: { readonly id: string; readonly busy: boolean; readonly photos: ComposerPhotos }) {
  const t = useT();
  return (
    <label className="hc-ib" title={t("track.issue.photos.add")}>
      <Icon icon={ImageAdd02Icon} className="i" />
      <input type="file" accept={PHOTO_TYPES} multiple disabled={busy} aria-label={t("track.issue.photos.add")} aria-describedby={photos.problem ? `${id}-photo-error` : undefined}
        onChange={(e) => { photos.choose([...(e.target.files ?? [])]); e.target.value = ""; }} />
    </label>
  );
}

export function Composer({ id, label, placeholder, sendLabel, value, busy, box, fault, problem, status, photos, above, onChange, onSend }: ComposerProps) {
  const t = useT();
  const locale = useLocale();
  const [drag, setDrag] = useState(false);
  useGrowingBox(box, value);
  const takesFiles = Boolean(photos) && !busy;

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229 || !realKeyboard()) return;
    e.preventDefault();
    onSend();
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files];
    if (!photos || busy || files.length === 0) return;
    e.preventDefault();
    photos.choose(files);
  };
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!takesFiles || !carriesFiles(e)) return;
    e.preventDefault();
    setDrag(true);
  };
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false); };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!takesFiles || !carriesFiles(e)) return;
    e.preventDefault();
    setDrag(false);
    photos?.choose([...e.dataTransfer.files]);
  };

  const described = [fault ? `${id}-error` : "", `${id}-count`, `${id}-safe`].filter(Boolean).join(" ");
  const classes = `hc-cmp${drag ? " drag" : ""}${fault ? " bad" : ""}`;
  return (
    <form method="post" noValidate className="hc-cw-in" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
      {above}
      <div className={classes} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
        {photos ? <p className="hc-drop" aria-hidden="true"><Icon icon={ImageAdd02Icon} className="i" />{t("helpChat.composer.drop")}</p> : null}
        {photos && photos.list.length > 0 ? <PhotoTray photos={photos.list} disabled={busy} onRemove={photos.remove} /> : null}
        <label htmlFor={id} className="cx-sr">{label}</label>
        <textarea ref={box} id={id} className="hc-ta" rows={1} maxLength={MAX_WORDS} value={value} readOnly={busy} placeholder={placeholder} aria-invalid={fault ? true : undefined}
          aria-describedby={described} onChange={(e) => onChange(e.target.value)} onKeyDown={onKey} onPaste={onPaste} />
        <div className="hc-row">
          {photos && photos.list.length < MAX_PHOTOS ? <AddPhotos id={id} busy={busy} photos={photos} /> : null}
          <span id={`${id}-count`} className="hc-cnt">{t("helpChat.composer.count", { used: formatCount(value.length, locale), max: formatCount(MAX_WORDS, locale) })}</span>
          <button type="submit" className={value.trim() ? "hc-send" : "hc-send idle"} aria-label={sendLabel} disabled={busy}>
            {busy ? <i className="wb-spin" /> : <Icon icon={ArrowUp02Icon} className="i" />}
          </button>
        </div>
      </div>
      {fault ? <Fault id={`${id}-error`}>{fault}</Fault> : null}
      {photos?.problem ? <Fault id={`${id}-photo-error`}>{t(`track.issue.photos.${photos.problem}`)}</Fault> : null}
      {problem ? <Fault soft={problem === "limited"}>{t(`track.issue.${problem}`)}</Fault> : null}
      {status === undefined ? null : <p role="status" className="hc-said">{status}</p>}
      <div className="hc-ft"><span id={`${id}-safe`}>{t("helpChat.composer.safe")}</span><Keys /></div>
    </form>
  );
}
