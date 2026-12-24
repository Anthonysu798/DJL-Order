// The announcement above the navigation. Closing it lasts for this visit only.
"use client";
import { useT } from "@maple/i18n";
import { Icon, GoIcon } from "@maple/ui";
import { useState } from "react";
import { SIGN_UP } from "../destinations.ts";
import { NewsArt } from "./NewsArt.tsx";
import "../styles/news.css";

export function NewsBar() {
  const t = useT();
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <aside className="ab" aria-label={t("landing.news.label")}>
      <NewsArt />
      <p className="ab-say">
        <span className="ab-in">{t("landing.news.text")}<span className="ab-more">{t("landing.news.more")}</span></span>
        <a className="ab-go" href={SIGN_UP}><span className="ab-long">{t("landing.news.go")}</span><span className="ab-short">{t("landing.news.goShort")}</span><Icon icon={GoIcon} size={18} strokeWidth={2} className="flex-none" /></a>
      </p>
      <button className="ab-x" type="button" onClick={() => { document.querySelector<HTMLElement>(".nv-logo")?.focus({ preventScroll: true }); setOpen(false); }} aria-label={t("landing.news.close")}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /></svg>
      </button>
    </aside>
  );
}
