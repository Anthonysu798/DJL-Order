// The frame of restaurant setup: the black strip with the crew driving past, the white bar with the name and the language
// menu, then the page. It carries the language and direction of the setup words, which can differ from the site's.
"use client";
import "@fontsource-variable/geist/wght.css";
import { useT } from "@maple/i18n";
import { Notice } from "@maple/ui";
import type { ReactNode } from "react";
import { LanguageMenu } from "./language/LanguageMenu.tsx";
import { useSetupLanguage } from "./language/SetupLanguage.tsx";
import { Convoy, Crew, Food } from "./pixel/Pixels.tsx";
import "./styles/onboarding.css";

function Strip() {
  const t = useT();
  return (
    <div className="ob-strip">
      <div aria-hidden className="ob-side" style={{ left: 16 }}><Food kind="burger" /><Food kind="fries" className="far" /></div>
      <div aria-hidden className="ob-side" style={{ right: 16 }}><Food kind="boba" /></div>
      <div aria-hidden className="ob-trip"><Convoy /></div>
      <div aria-hidden className="ob-road" />
      <p className="ob-say"><bdi>{t("onboarding.strip")}</bdi></p>
    </div>
  );
}

export function SetupShell({ children }: { readonly children: ReactNode }) {
  const t = useT();
  const { lang, dir, draft } = useSetupLanguage();
  return (
    <div className="ob min-h-dvh" lang={lang} dir={dir}>
      <Strip />
      <header className="border-b border-line bg-surface text-ink">
        <div className="mx-auto flex min-h-16 w-full max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
          <p className="flex min-w-0 items-end gap-3" dir="ltr">
            <Crew className="mb-1" />
            <span lang="en" className="ob-title truncate pb-1.5 text-[19px] font-semibold tracking-[-0.01em]">DJL Order</span>
          </p>
          <LanguageMenu />
        </div>
      </header>
      {draft ? <div className="mx-auto w-full max-w-[1200px] px-3 pt-4 sm:px-6"><Notice tone="info">{t("onboarding.language.draft")}</Notice></div> : null}
      {children}
    </div>
  );
}
