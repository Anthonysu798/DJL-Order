// Non-loaded states of the tracking page: skeleton, the one calm "link isn't valid" state (wrong token, expired
// guest window and unknown order all look the same — no existence oracle), and a load error with retry.
"use client";
import { useT } from "@maple/i18n";
import { AlertIcon, Brand, Button, buttonVariants, ClockIcon, EmptyState, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { LanguagePicker, MachineDraftedNotice } from "../language-picker/index.ts";

export function TrackingHeader() {
  return (
    <header className="px-3 pt-3">
      <div className="m-glass mx-auto flex w-full max-w-[512px] items-center justify-between gap-3 rounded-full border border-line py-1.5 pr-2 pl-5 shadow-card sm:pl-6"><Brand /><LanguagePicker /></div>
      <MachineDraftedNotice className="mx-auto w-full max-w-[560px] px-4 pt-2 sm:px-6" />
    </header>
  );
}

/** Stays on screen for the whole visit on a test order (CHK-009 pattern). */
export function TestOrderNotice() {
  const t = useT();
  return (
    <div className="sticky top-0 z-10 bg-warning-wash">
      <p role="note" className="mx-auto w-full max-w-[560px] px-4 py-2.5 text-sm font-medium text-ink sm:px-6">{t("track.testOrder")}</p>
    </div>
  );
}

export function TrackingSkeleton() {
  const t = useT();
  return (
    <div className="flex flex-col gap-4 pt-6" aria-busy>
      <p role="status" className="sr-only">{t("track.loading")}</p>
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-9 w-4/5" />
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="mt-3 h-10" />
      <Skeleton className="h-24 rounded-lg" />
      <Skeleton className="h-40 rounded-lg" />
    </div>
  );
}

function FocusedBox({ children, role }: { readonly children: ReactNode; readonly role: "alert" | "status" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return <div ref={ref} tabIndex={-1} role={role} className="m-card mt-4 px-6 outline-none">{children}</div>;
}

export function LinkInvalid() {
  const t = useT();
  return (
    <FocusedBox role="status">
      <EmptyState icon={ClockIcon} title={t("track.invalid.title")} body={t("track.invalid.body")}
        action={<Link href="/account" className={buttonVariants({ variant: "secondary" })}>{t("account.signIn.title")}</Link>} />
    </FocusedBox>
  );
}

export function LoadError({ onRetry }: { readonly onRetry: () => void }) {
  const t = useT();
  return (
    <FocusedBox role="alert">
      <EmptyState icon={AlertIcon} title={t("track.error.title")} body={t("track.error.body")}
        action={<Button variant="primary" onClick={onRetry}>{t("track.actions.retry")}</Button>} />
    </FocusedBox>
  );
}
