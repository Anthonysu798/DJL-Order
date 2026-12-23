// One choice and a few words. An allergic reaction puts 911 first, before anything we can do (07 UX-009, 09 §4).
"use client";
import type { OrderIssueBody, OrderIssueResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button } from "@maple/ui";
import { useRef, useState, type FormEvent } from "react";
import { ApiFailure } from "../api/index.ts";
import { trackingApi } from "../order-tracking/index.ts";
import { problemOf } from "./issueWords.ts";
import { PhotoPicker } from "./PhotoPicker.tsx";
import { sendPhotos, type Photo, type PhotosLeft } from "./photos.ts";

type Category = OrderIssueBody["category"];
const CATEGORIES = ["MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "ALLERGY_REACTION", "OTHER"] as const satisfies readonly Category[];
const MAX = 1_000;

interface Props {
  readonly orderId: string; readonly token: string | null;
  readonly onSent: (r: OrderIssueResult, photos: PhotosLeft) => void; readonly onGone: () => void;
}

export function IssueForm({ orderId, token, onSent, onGone }: Props) {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  const [category, setCategory] = useState<Category>("MISSING_ITEM");
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<readonly Photo[]>([]);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReturnType<typeof problemOf> | null>(null);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const description = text.trim();
    setMissing(!description);
    if (!description) { box.current?.focus(); return; }
    setBusy(true);
    setProblem(null);
    try {
      const sent = await trackingApi.report(orderId, token, { category, description });
      onSent(sent, await sendPhotos(orderId, token, sent.case_id, photos)); // the report is in already, whatever happens to these
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 404) { onGone(); return; }
      setProblem(problemOf(e));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
      <fieldset className="flex flex-col">
        <legend className="mb-1 text-base font-medium text-ink">{t("track.issue.question")}</legend>
        {CATEGORIES.map((c) => (
          <label key={c} className="-mx-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 text-base text-ink hover:bg-sunken">
            <input type="radio" name="category" value={c} checked={category === c} onChange={() => setCategory(c)} disabled={busy} className="size-[18px] shrink-0 accent-[var(--m-accent)]" />
            {t(`track.issue.category.${c}`)}
          </label>
        ))}
      </fieldset>
      <div aria-live="assertive">{category === "ALLERGY_REACTION" ? <Banner tone="danger">{t("track.issue.emergency")}</Banner> : null}</div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="issue-details" className="text-sm font-medium text-ink">{t("track.issue.details")}</label>
        <textarea ref={box} id="issue-details" rows={4} maxLength={MAX} value={text} disabled={busy} aria-invalid={missing || undefined}
          aria-describedby={missing ? "issue-error issue-hint" : "issue-hint"} onChange={(e) => { setText(e.target.value); if (e.target.value.trim()) setMissing(false); }}
          className="rounded-sm border border-field bg-surface px-3 py-2.5 text-base text-ink hover:border-line-strong focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none aria-invalid:border-danger" />
        {missing ? <p id="issue-error" role="alert" className="text-sm text-danger">{t("track.issue.detailsMissing")}</p> : null}
        <p id="issue-hint" className="text-sm text-ink-subtle">{t("track.issue.detailsHint")}</p>
      </div>
      <PhotoPicker photos={photos} disabled={busy} onChange={setPhotos} />
      {problem ? <div role="alert"><Banner tone={problem === "limited" ? "warning" : "danger"}>{t(`track.issue.${problem}`)}</Banner></div> : null}
      <div className="flex flex-col gap-3">
        <Button type="submit" variant="primary" size="lg" busy={busy} className="w-fit min-w-40">{t("track.issue.send")}</Button>
        <p className="max-w-[60ch] text-sm text-ink-subtle">{t("track.issue.refunds")}</p>
      </div>
    </form>
  );
}
