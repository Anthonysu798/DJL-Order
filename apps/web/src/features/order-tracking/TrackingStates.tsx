// Non-loaded states of the tracking page: skeleton, the one calm "link isn't valid" state (wrong token, expired
// guest window and unknown order all look the same — no existence oracle), and a load error with retry.
"use client";
import { useT } from "@maple/i18n";
import { Button, buttonVariants, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { BillPart, LeadPart, PAGE_TITLE, SplitSheet, TestLine } from "../plain-page/index.ts";

export function TestOrderNotice() {
  const t = useT();
  return <TestLine>{t("track.testOrder")}</TestLine>;
}

export function TrackingSkeleton() {
  const t = useT();
  return (
    <div aria-busy>
      <p role="status" className="sr-only">{t("track.loading")}</p>
      <SplitSheet>
        <LeadPart>
          <Skeleton className="h-5 w-1/2" /><Skeleton className="mt-3 h-8 w-4/5" /><Skeleton className="mt-3 h-5 w-2/3" />
          <Skeleton className="mt-8 h-14 w-48" /><Skeleton className="mt-8 h-32 w-40" />
        </LeadPart>
        <BillPart><Skeleton className="h-6 w-36" /><Skeleton className="mt-5 h-5 w-4/5" /><Skeleton className="mt-5 h-14" /></BillPart>
      </SplitSheet>
    </div>
  );
}

/** One thing to say and one next step. It takes the focus, because it replaced what was there. */
function PlainMessage({ role, title, body, action }: { readonly role: "alert" | "status"; readonly title: string; readonly body: string; readonly action: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div ref={ref} tabIndex={-1} role={role} className="py-12 outline-none">
      <h1 className={PAGE_TITLE}>{title}</h1>
      <p className="mt-3 max-w-[56ch] text-[15px] text-ink-muted">{body}</p>
      <div className="mt-6">{action}</div>
    </div>
  );
}

export function LinkInvalid() {
  const t = useT();
  return <PlainMessage role="status" title={t("track.invalid.title")} body={t("track.invalid.body")}
    action={<Link href="/account" className={buttonVariants({ variant: "secondary", shape: "key" })}>{t("account.signIn.title")}</Link>} />;
}

export function LoadError({ onRetry }: { readonly onRetry: () => void }) {
  const t = useT();
  return <PlainMessage role="alert" title={t("track.error.title")} body={t("track.error.body")}
    action={<Button variant="primary" size="lg" shape="key" onClick={onRetry}>{t("track.actions.retry")}</Button>} />;
}
