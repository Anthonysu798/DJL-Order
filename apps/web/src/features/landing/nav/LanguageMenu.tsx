// 32 languages with a search. Each is written in itself; the English name helps whoever is looking on someone's behalf.
"use client";
import { useT } from "@maple/i18n";
import { PAGE_LANGUAGES } from "@maple/i18n/openings";
import { Icon, SearchIcon, TickIcon } from "@maple/ui";
import { useState } from "react";
import { useOpening } from "../opening/index.ts";

export function LanguageMenu({ onPick }: { readonly onPick: () => void }) {
  const t = useT();
  const { code: now, choose } = useOpening();
  const [find, setFind] = useState("");
  const word = find.trim().toLowerCase();
  const found = PAGE_LANGUAGES.filter((l) => !word || l.own.toLowerCase().includes(word) || l.english.toLowerCase().includes(word));
  return (
    <div className="nv-pop nv-lang">
      <label className="relative block">
        <span className="sr-only">{t("landing.nav.findLanguage")}</span>
        <Icon icon={SearchIcon} size={20} strokeWidth={1.5} className="absolute top-3.5 left-3.5 text-ash" />
        <input className="seek nv-seek h-12 w-full rounded-[10px] bg-white/8 pr-3 pl-11 text-[17px] font-normal text-white" type="search" value={find} onChange={(e) => { setFind(e.target.value); }} placeholder={t("landing.nav.findLanguage")} />
      </label>
      <div role="group" aria-label={t("landing.nav.languages")} className="mt-2 max-h-[min(432px,60vh)] overflow-y-auto overscroll-contain">
        {found.map(({ code, own, english }) => (
          <button key={code} type="button" lang={code} aria-pressed={code === now} onClick={() => { choose(code); onPick(); }}
            className={`nv-row grid min-h-12 w-full grid-cols-[1fr_auto_20px] items-center gap-3 rounded-[10px] px-3 text-left text-[17px] ${code === now ? "bg-white/10" : ""}`}>
            <span dir="auto" className="text-left">{own}</span>
            <span lang="en" className="text-[15px] text-ash">{own === english ? "" : english}</span>
            <Icon icon={TickIcon} size={20} strokeWidth={2} className={code === now ? "" : "opacity-0"} />
          </button>
        ))}
        {found.length === 0 ? <p className="px-3 py-4 text-ash">{t("landing.nav.noLanguage")}</p> : null}
      </div>
    </div>
  );
}
