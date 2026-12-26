// The photos on a report: small ones in the message box before it is sent, larger ones in the customer's own message
// afterwards. The previews never leave the page; the files go up after the report itself (photos.ts).
"use client";
import { useT } from "@maple/i18n";
import { Cancel01Icon, Icon } from "@maple/ui";
import { useEffect, useState } from "react";
import type { Photo } from "./photos.ts";

function usePhotoUrl(file: File): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return url;
}

function Thumb({ photo, n, disabled, onRemove }: { readonly photo: Photo; readonly n: number; readonly disabled: boolean; readonly onRemove: () => void }) {
  const t = useT();
  const url = usePhotoUrl(photo.file);
  return (
    <li className="hc-at">
      {url ? <img src={url} alt={t("track.issue.photos.one", { number: n })} /> : <span className="hc-fi sk" />}
      {/* The file's own name is the customer's: shown as text, never sent anywhere. */}
      <span className="n" aria-hidden="true"><b>{photo.file.name}</b><span>{t("track.issue.photos.one", { number: n })}</span></span>
      <button type="button" className="hc-x" disabled={disabled} onClick={onRemove} aria-label={t("track.issue.photos.remove", { number: n })}><Icon icon={Cancel01Icon} className="i s" /></button>
    </li>
  );
}

interface TrayProps { readonly photos: readonly Photo[]; readonly disabled: boolean; readonly onRemove: (key: string) => void }

/** What is about to be sent, each with a way to take it back. */
export function PhotoTray({ photos, disabled, onRemove }: TrayProps) {
  const t = useT();
  return (
    <ul className="hc-tray" aria-label={t("helpChat.composer.photos")}>
      {photos.map((p, i) => <Thumb key={p.key} photo={p} n={i + 1} disabled={disabled} onRemove={() => onRemove(p.key)} />)}
    </ul>
  );
}

function Sent({ photo, n }: { readonly photo: Photo; readonly n: number }) {
  const t = useT();
  const url = usePhotoUrl(photo.file);
  return <li>{url ? <img className="hc-ph" src={url} alt={t("track.issue.photos.one", { number: n })} /> : <span className="hc-ph sk" />}</li>;
}

/** The same photos in the message that was sent. Only this visit has them: the thread does not return photos. */
export function SentPhotos({ photos }: { readonly photos: readonly Photo[] }) {
  const t = useT();
  if (photos.length === 0) return null;
  return <ul className="hc-fs" aria-label={t("helpChat.thread.photos")}>{photos.map((p, i) => <Sent key={p.key} photo={p} n={i + 1} />)}</ul>;
}
