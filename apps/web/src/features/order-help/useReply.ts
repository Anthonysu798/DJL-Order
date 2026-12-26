// An answer to the support team on one case (09 §5). The key stays the same until the words change, so a send that is
// tried again arrives once.
"use client";
import type { OrderSupportThread } from "@maple/contracts";
import { useRef, useState, type RefObject } from "react";
import { trackingApi } from "../order-tracking/index.ts";
import { problemOf, type SendProblem } from "./issueWords.ts";

export interface ReplyDraft {
  readonly box: RefObject<HTMLTextAreaElement | null>;
  readonly text: string;
  readonly missing: boolean;
  readonly busy: boolean;
  /** The last answer went; cleared as soon as they write again. */
  readonly sent: boolean;
  readonly problem: SendProblem | null;
  readonly setText: (v: string) => void;
  readonly send: () => Promise<void>;
}

interface Args { readonly orderId: string; readonly token: string | null; readonly caseId: string; readonly show: (t: OrderSupportThread) => void }

export function useReply({ orderId, token, caseId, show }: Args): ReplyDraft {
  const box = useRef<HTMLTextAreaElement>(null);
  const key = useRef("");
  const [text, setWords] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<SendProblem | null>(null);

  const send = async () => {
    if (busy) return;
    const body = text.trim();
    setMissing(!body);
    if (!body) { box.current?.focus(); return; }
    setBusy(true);
    setProblem(null);
    key.current ||= crypto.randomUUID();
    try {
      show(await trackingApi.answer(orderId, token, caseId, body, key.current));
      key.current = "";
      setWords("");
      setSent(true);
    } catch (err) { setProblem(problemOf(err)); } finally { setBusy(false); }
  };

  return { box, text, missing, busy, sent, problem, send, setText: (v) => { setWords(v); setMissing(false); setSent(false); key.current = ""; } };
}
