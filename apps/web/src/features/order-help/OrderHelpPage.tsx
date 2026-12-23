// /help/orders/[id] (07 UX-009): what went wrong with this order, in the customer's words. Opened from the order page,
// from the account, or from a chat's "Get help" link; the same proof as tracking opens it (link token or session).
"use client";
import type { OrderIssueResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, buttonVariants, CheckCircleIcon, Icon, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useOnline } from "../connectivity/index.ts";
import { LinkInvalid, LoadError, TrackingSkeleton, useTracking } from "../order-tracking/index.ts";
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
      {left.waiting.length > 0 ? <Banner tone="warning" action={<Button size="sm" busy={busy} onClick={() => void again()}>{t("common.actions.retry")}</Button>}>{t("track.issue.photos.waiting", { quantity: left.waiting.length })}</Banner> : null}
      {left.unreadable > 0 ? <Banner tone="warning">{t("track.issue.photos.unreadable", { quantity: left.unreadable })}</Banner> : null}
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
      <h2 className="flex items-center gap-2 font-display text-[22px] font-medium text-ink"><Icon icon={CheckCircleIcon} size={22} />{t("track.issue.sentTitle")}</h2>
      {result.priority === "URGENT" ? <Banner tone="danger">{t("track.issue.sentUrgent")}</Banner> : null}
      <p className="max-w-[60ch] text-base text-ink-muted">{t("track.issue.sentBody", { store })}</p>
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
      {talked && !another && !sent ? <Button className="w-fit" onClick={() => setAnother(true)}>{t("track.support.another")}</Button> : null}
      {!sent && (another || !talked) ? <IssueForm orderId={orderId} token={token} onSent={(result, photos) => { setSent({ result, photos }); setAnother(false); }} onGone={onGone} /> : null}
    </>
  );
}

export function OrderHelpPage({ orderId }: { readonly orderId: string }) {
  const t = useT();
  const online = useOnline();
  const { state, token, reload, gone } = useTracking(orderId, null);
  let body;
  if (state.kind === "loading") body = <TrackingSkeleton />;
  else if (state.kind === "invalid") body = <LinkInvalid />;
  else if (state.kind === "error") body = <LoadError onRetry={reload} />;
  else {
    const { store_name: store, short_code: code } = state.order;
    body = (
      <>
        <p className="m-tnum -mt-4 text-[15px] break-words text-ink-muted">{store}{code ? ` · ${t("track.orderCode", { code })}` : ""}</p>
        <Help orderId={orderId} token={token} store={store} onGone={gone} />
        <Link href={`/o/${orderId}`} className={`${buttonVariants({ variant: "secondary" })} w-fit`}>{t("track.issue.back")}</Link>
      </>
    );
  }
  return (
    <main id="main" className="mx-auto flex w-full max-w-[620px] flex-1 flex-col gap-6 px-4 py-8 pb-16 sm:px-6 sm:py-12">
      {!online ? <Banner tone="offline">{t("track.offline")}</Banner> : null}
      <h1 className="font-display text-[30px] leading-tight font-medium text-ink sm:text-[36px]">{t("track.issue.title")}</h1>
      {body}
    </main>
  );
}
