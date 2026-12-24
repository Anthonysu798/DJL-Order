// /help/orders/[id] (07 UX-009): what went wrong with this order, in the customer's words. Opened from the order page,
// from the account, or from a chat's "Get help" link; the same proof as tracking opens it (link token or session).
"use client";
import type { OrderIssueResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { BackIcon, Button, CheckCircleIcon, Icon, Notice, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useOnline } from "../connectivity/index.ts";
import { LinkInvalid, LoadError, useTracking } from "../order-tracking/index.ts";
import { PAGE_TITLE, PLAIN_WIDTH } from "../plain-page/index.ts";
import { IssueForm } from "./IssueForm.tsx";
import { sendPhotos, type PhotosLeft } from "./photos.ts";
import { SupportConversation } from "./SupportConversation.tsx";
import { useSupportThread } from "./useSupportThread.ts";

/** The report arrived but some photos did not: say so, and let them try again without writing it all once more. */
function PhotosMissing({ first, retry }: { readonly first: PhotosLeft; readonly retry: (left: PhotosLeft) => Promise<PhotosLeft> }) {
  const t = useT();
  const [left, setLeft] = useState(first);
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    const next = await retry(left);
    setLeft({ ...next, unreadable: next.unreadable + left.unreadable });
    setBusy(false);
  };
  return (
    <>
      {left.waiting.length > 0 ? <Notice tone="warning" action={<Button shape="key" busy={busy} onClick={() => void again()}>{t("common.actions.retry")}</Button>}>{t("track.issue.photos.waiting", { quantity: left.waiting.length })}</Notice> : null}
      {left.unreadable > 0 ? <Notice tone="warning">{t("track.issue.photos.unreadable", { quantity: left.unreadable })}</Notice> : null}
    </>
  );
}

interface SentProps { readonly result: OrderIssueResult; readonly photos: PhotosLeft; readonly store: string; readonly retry: (left: PhotosLeft) => Promise<PhotosLeft> }

function Sent({ result, photos, store, retry }: SentProps) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div ref={ref} tabIndex={-1} role="status" className="flex flex-col gap-3 outline-none">
      <h2 className="flex items-center gap-2 text-[17px] leading-6 font-medium text-ink"><Icon icon={CheckCircleIcon} size={20} />{t("track.issue.sentTitle")}</h2>
      {result.priority === "URGENT" ? <Notice tone="danger">{t("track.issue.sentUrgent")}</Notice> : null}
      <p className="max-w-[60ch] text-[15px] text-ink-muted">{t("track.issue.sentBody", { store })}</p>
      <p className="m-tnum text-sm text-ink-subtle">{t("track.issue.reference", { reference: result.reference })}</p>
      <PhotosMissing first={photos} retry={retry} />
    </div>
  );
}

/** What was already reported comes first; a second report is one tap further, so an answer isn't sent as a new problem. */
function Help({ orderId, token, store, onGone }: { readonly orderId: string; readonly token: string | null; readonly store: string; readonly onGone: () => void }) {
  const t = useT();
  const thread = useSupportThread(orderId, token);
  const [sent, setSent] = useState<{ readonly result: OrderIssueResult; readonly photos: PhotosLeft } | null>(null);
  const [another, setAnother] = useState(false);
  if (thread.cases === null) return <Skeleton className="h-40 w-full" />;
  const talked = thread.cases.length > 0;
  return (
    <>
      {sent ? <Sent {...sent} store={store} retry={(left) => sendPhotos(orderId, token, left.caseId, left.waiting)} /> : null}
      {talked ? <SupportConversation orderId={orderId} token={token} thread={thread} /> : null}
      {talked && !another && !sent ? <Button shape="key" className="w-fit" onClick={() => setAnother(true)}>{t("track.support.another")}</Button> : null}
      {!sent && (another || !talked) ? <IssueForm orderId={orderId} token={token} onSent={(result, photos) => { setSent({ result, photos }); setAnother(false); }} onGone={onGone} /> : null}
    </>
  );
}

export function OrderHelpPage({ orderId }: { readonly orderId: string }) {
  const t = useT();
  const online = useOnline();
  const { state, token, reload, gone } = useTracking(orderId, null);
  let body;
  if (state.kind === "loading") body = <div aria-busy><p role="status" className="sr-only">{t("track.loading")}</p><Skeleton className="mt-8 h-8 w-2/3" /><Skeleton className="mt-8 h-80" /></div>;
  else if (state.kind === "invalid") body = <LinkInvalid />;
  else if (state.kind === "error") body = <LoadError onRetry={reload} />;
  else {
    const { store_name: store, short_code: code } = state.order;
    body = (
      <>
        <Link href={`/o/${orderId}`} className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-sm pr-2 text-[15px] text-ink-muted transition-colors duration-150 hover:text-ink"><Icon icon={BackIcon} />{t("track.issue.back")}</Link>
        <h1 className={`${PAGE_TITLE} mt-3`}>{t("track.issue.title")}</h1>
        <p className="m-tnum mt-2 text-[15px] break-words text-ink-muted">{store}{code ? ` · ${t("track.orderCode", { code })}` : ""}</p>
        <div className="mt-8 flex flex-col gap-8"><Help orderId={orderId} token={token} store={store} onGone={gone} /></div>
      </>
    );
  }
  return (
    <main id="main" className={`${PLAIN_WIDTH} flex-1 pt-4 pb-20 sm:pt-8`}>
      <div className="max-w-[600px]">
        {!online ? <Notice tone="offline" className="mb-6">{t("track.offline")}</Notice> : null}
        {body}
      </div>
    </main>
  );
}
