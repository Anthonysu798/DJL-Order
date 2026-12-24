// Up to three photos of what arrived. The previews never leave the page until the report is sent.
"use client";
import { useT } from "@maple/i18n";
import { CloseIcon, Icon, PhotoIcon } from "@maple/ui";
import { useEffect, useState } from "react";
import { addPhotos, MAX_PHOTOS, PHOTO_TYPES, type Photo, type PhotoProblem } from "./photos.ts";

function Preview({ photo, n, disabled, onRemove }: { readonly photo: Photo; readonly n: number; readonly disabled: boolean; readonly onRemove: () => void }) {
  const t = useT();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(photo.file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [photo.file]);
  return (
    <li className="relative size-24 overflow-hidden rounded-sm border border-line bg-sunken">
      {url ? <img src={url} alt={t("track.issue.photos.one", { number: n })} className="size-full object-cover" /> : null}
      <button type="button" disabled={disabled} onClick={onRemove} aria-label={t("track.issue.photos.remove", { number: n })}
        className="absolute top-0 right-0 grid size-11 place-items-center focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none focus-visible:ring-inset">
        <span className="grid size-7 place-items-center rounded-full border border-line bg-surface text-ink"><Icon icon={CloseIcon} size={16} /></span>
      </button>
    </li>
  );
}

export function PhotoPicker({ photos, disabled, onChange }: { readonly photos: readonly Photo[]; readonly disabled: boolean; readonly onChange: (next: readonly Photo[]) => void }) {
  const t = useT();
  const [problem, setProblem] = useState<PhotoProblem | null>(null);
  const choose = (files: readonly File[]) => {
    const next = addPhotos(photos, files);
    setProblem(next.problem);
    onChange(next.photos);
  };
  return (
    <div role="group" aria-labelledby="issue-photos" className="flex flex-col gap-2">
      <p id="issue-photos" className="text-sm font-medium text-ink">{t("track.issue.photos.label")}</p>
      {photos.length > 0 ? (
        <ul className="flex flex-wrap gap-3">
          {photos.map((p, i) => <Preview key={p.key} photo={p} n={i + 1} disabled={disabled} onRemove={() => { setProblem(null); onChange(photos.filter((x) => x.key !== p.key)); }} />)}
        </ul>
      ) : null}
      {photos.length < MAX_PHOTOS ? (
        <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-sm border border-line-strong bg-surface px-5 text-[15px] font-medium text-ink transition-colors duration-150 hover:border-ink hover:bg-sunken has-disabled:cursor-default has-disabled:opacity-60 has-focus-visible:ring-2 has-focus-visible:ring-focus">
          <Icon icon={PhotoIcon} size={20} />{t("track.issue.photos.add")}
          <input type="file" accept={PHOTO_TYPES} multiple disabled={disabled} aria-describedby={problem ? "issue-photos-error issue-photos-hint" : "issue-photos-hint"} className="sr-only"
            onChange={(e) => { choose([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </label>
      ) : null}
      {problem ? <p id="issue-photos-error" role="alert" className="m-fault">{t(`track.issue.photos.${problem}`)}</p> : null}
      <p id="issue-photos-hint" className="text-sm text-ink-subtle">{t("track.issue.photos.hint")}</p>
    </div>
  );
}
