// Bar and test line of the pages without the shop around them: checkout, the order page, the receipt.
"use client";
import { Brand, StatusDot } from "@maple/ui";
import type { ReactNode } from "react";
import { LanguagePicker, MachineDraftedNotice } from "../language-picker/index.ts";

/** The page's width: put it on <main> too. */
export const PLAIN_WIDTH = "mx-auto w-full max-w-[1040px] px-4 sm:px-6";

export function PlainHeader({ aside }: { readonly aside?: ReactNode }) {
  return (
    <header>
      <div className="border-b border-line">
        <div className={`${PLAIN_WIDTH} flex min-h-14 items-center justify-between gap-3 sm:min-h-16`}>
          <Brand />
          <div className="flex items-center gap-3">{aside}<LanguagePicker className="-mr-3" /></div>
        </div>
      </div>
      <MachineDraftedNotice className={`${PLAIN_WIDTH} pt-3`} />
    </header>
  );
}

/** Stays on screen for the whole visit whenever no real money moves (CHK-009). One line, so it covers little. */
export function TestLine({ children, more }: { readonly children: string; readonly more?: string }) {
  return (
    <div className="sticky top-0 z-10 border-b border-line bg-sunken">
      <p className={`${PLAIN_WIDTH} flex items-center gap-2.5 py-2.5 text-sm text-ink`} role="note">
        <StatusDot tone="warning" />
        <span><strong className="font-medium">{children}</strong>{more ? <> <span className="hidden text-ink-muted md:inline">{more}</span></> : null}</span>
      </p>
    </div>
  );
}
