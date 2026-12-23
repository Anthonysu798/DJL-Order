// Going from one customer page to the next: the old page leaves, the new one rises in. Header and footer stay still.
"use client";
import { usePathname } from "next/navigation";
import { ViewTransition, type ReactNode } from "react";

export function PageMotion({ children }: { readonly children: ReactNode }) {
  return <ViewTransition key={usePathname()} enter="m-page" exit="m-page" default="none"><div className="flex flex-1 flex-col">{children}</div></ViewTransition>;
}
