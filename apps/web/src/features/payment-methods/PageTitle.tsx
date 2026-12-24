// The title of both views of the page. They change without a page load, so the second one takes the focus.
"use client";
import { useEffect, useRef } from "react";

export function PageTitle({ children, className = "", focus = false }: { readonly children: string; readonly className?: string; readonly focus?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) ref.current?.focus(); }, [focus]);
  return <h1 ref={ref} tabIndex={-1} className={`text-[32px] leading-[1.15] font-bold tracking-[-0.02em] text-balance text-ink outline-none sm:text-[36px] ${className}`}>{children}</h1>;
}
