// The language of the page's opening. The site's four languages change the whole site, as its language picker does. The other 28
// are drafts of the main lines only: they change those lines here and nothing else, and are loaded when somebody picks one.
"use client";
import { isLocale, useLocale, useT } from "@maple/i18n";
import type { Opening } from "@maple/i18n/openings";
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from "react";
import { setLocale } from "../../preference-actions/index.ts";
import { localizedPath, within } from "../../search-engines/index.ts";

interface OpeningValue {
  readonly code: string;
  readonly words: Opening;
  readonly dir: "ltr" | "rtl";
  /** Scripts whose headings may sit tight. */
  readonly tight: boolean;
  /** Only the main lines are in this language. */
  readonly draft: boolean;
  readonly choose: (code: string) => void;
  /** The same public page in the language of this address. */
  readonly link: (path: string) => string;
}
const PAGE = "/restaurants";
const RTL = new Set(["ar", "fa", "he", "ur"]);
const TIGHT = new Set(["en-CA", "fr-CA", "nl", "fil", "de", "id", "it", "pl", "pt", "ro", "es", "sw", "sv", "tr", "vi", "el", "ru", "uk"]);
const Context = createContext<OpeningValue | null>(null);

/** `base`: "" or the language this address starts with, "/fr". */
export function OpeningProvider({ base, children }: { readonly base: string; readonly children: ReactNode }) {
  const t = useT(), locale = useLocale();
  const [draft, setDraft] = useState<{ readonly code: string; readonly words: Opening } | null>(null);

  const choose = useCallback((code: string) => {
    if (!isLocale(code)) {
      void import("@maple/i18n/openings/words").then(({ OPENINGS }) => { const words = OPENINGS[code]; if (words) setDraft({ code, words }); });
      return;
    }
    setDraft(null);
    if (code === locale) return;
    // A full load: the whole page changes, and its address says which language a copied link will open in.
    void setLocale(code).then(() => { window.location.assign(`${localizedPath(code, PAGE)}${window.location.hash}`); });
  }, [locale]);

  const value = useMemo<OpeningValue>(() => {
    const code = draft?.code ?? locale;
    const words = draft?.words ?? {
      how: t("landing.nav.how"), keep: t("landing.nav.keep"), questions: t("landing.nav.questions"), signIn: t("landing.signIn"), add: t("landing.add"),
      title: t("landing.hero.title"), lead: t("landing.hero.lead"), try: t("landing.try"), guest: t("landing.handover.guest"), owner: t("landing.handover.owner"),
    };
    return { code, words, dir: RTL.has(code) ? "rtl" : "ltr", tight: TIGHT.has(code), draft: draft !== null, choose, link: (path) => within(base, path) };
  }, [draft, locale, t, choose, base]);
  return <Context value={value}>{children}</Context>;
}

export function useOpening(): OpeningValue {
  const value = use(Context);
  if (!value) throw new Error("useOpening needs an OpeningProvider");
  return value;
}
