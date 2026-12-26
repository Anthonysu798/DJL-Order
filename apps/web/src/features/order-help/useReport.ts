// A report being written: one kind, a few words, up to three photos. Sending it is two steps: the report first, then the
// photos one by one, so a slow connection or a bad file never costs the customer what they wrote (07 UX-009).
"use client";
import type { OrderIssueResult } from "@maple/contracts";
import { useRef, useState, type RefObject } from "react";
import { ApiFailure } from "../api/index.ts";
import { trackingApi } from "../order-tracking/index.ts";
import { problemOf, type IssueCategory, type SendProblem } from "./issueWords.ts";
import { addPhotos, sendPhotos, type Photo, type PhotoProblem, type PhotosLeft } from "./photos.ts";

/** What went, for the conversation to show until the thread itself has it. */
export interface SentReport {
  readonly result: OrderIssueResult;
  readonly left: PhotosLeft;
  readonly category: IssueCategory;
  readonly description: string;
  readonly photos: readonly Photo[];
  readonly at: string;
}

export interface ReportDraft {
  readonly box: RefObject<HTMLTextAreaElement | null>;
  readonly category: IssueCategory;
  readonly text: string;
  readonly photos: readonly Photo[];
  readonly photoProblem: PhotoProblem | null;
  readonly missing: boolean;
  readonly busy: boolean;
  readonly problem: SendProblem | null;
  readonly setCategory: (c: IssueCategory) => void;
  readonly setText: (v: string) => void;
  readonly choose: (files: readonly File[]) => void;
  readonly remove: (key: string) => void;
  readonly submit: () => Promise<void>;
}

interface Args { readonly orderId: string; readonly token: string | null; readonly onSent: (sent: SentReport) => void; readonly onGone: () => void }

export function useReport({ orderId, token, onSent, onGone }: Args): ReportDraft {
  const box = useRef<HTMLTextAreaElement>(null);
  const [category, setCategory] = useState<IssueCategory>("MISSING_ITEM");
  const [text, setWords] = useState("");
  const [photos, setPhotos] = useState<readonly Photo[]>([]);
  const [photoProblem, setPhotoProblem] = useState<PhotoProblem | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SendProblem | null>(null);

  const submit = async () => {
    if (busy) return;
    const description = text.trim();
    setMissing(!description);
    if (!description) { box.current?.focus(); return; }
    setBusy(true);
    setProblem(null);
    try {
      const result = await trackingApi.report(orderId, token, { category, description });
      const left = await sendPhotos(orderId, token, result.case_id, photos); // the report is in already, whatever happens to these
      onSent({ result, left, category, description, photos, at: new Date().toISOString() });
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 404) { onGone(); return; }
      setProblem(problemOf(e));
      setBusy(false);
    }
  };

  return {
    box, category, text, photos, photoProblem, missing, busy, problem, setCategory, submit,
    setText: (v) => { setWords(v); if (v.trim()) setMissing(false); },
    choose: (files) => { const next = addPhotos(photos, files); setPhotoProblem(next.problem); setPhotos(next.photos); },
    remove: (key) => { setPhotoProblem(null); setPhotos(photos.filter((p) => p.key !== key)); },
  };
}
