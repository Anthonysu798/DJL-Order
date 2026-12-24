// One line of the opening in the chosen language, marked with that language for screen readers.
"use client";
import type { Opening } from "@maple/i18n/openings";
import { htmlLang, isLocale } from "@maple/i18n";
import { useOpening } from "./OpeningProvider.tsx";

export function Said({ line }: { readonly line: keyof Opening }) {
  const { code, dir, words, draft } = useOpening();
  return draft ? <span lang={isLocale(code) ? htmlLang(code) : code} dir={dir}>{words[line]}</span> : <>{words[line]}</>;
}
