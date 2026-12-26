// 32 languages behind one button, with a search. Each is written in itself; the English name helps whoever is looking on
// somebody's behalf. The list opens in a portal, so it is styled with utilities only.
"use client";
import { useT } from "@maple/i18n";
import { PAGE_LANGUAGES } from "@maple/i18n/openings";
import { ChevronDownIcon, Icon, SearchIcon, TickIcon, WebIcon } from "@maple/ui";
import { Popover } from "radix-ui";
import { useState } from "react";
import { useSetupLanguage } from "./SetupLanguage.tsx";

export function LanguageMenu() {
  const t = useT();
  const { code: now, choose, pending } = useSetupLanguage();
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const word = find.trim().toLowerCase();
  const found = PAGE_LANGUAGES.filter((l) => !word || l.own.toLowerCase().includes(word) || l.english.toLowerCase().includes(word) || l.code.toLowerCase() === word);
  const current = PAGE_LANGUAGES.find((l) => l.code === now);
  return (
    <Popover.Root open={open} onOpenChange={(next) => { setOpen(next); if (!next) setFind(""); }}>
      <Popover.Trigger aria-label={t("onboarding.language.label")} aria-busy={pending || undefined}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#c4c4c4] bg-white px-3.5 text-[15px] font-medium text-[#0c0b0a] transition-colors hover:border-[#0c0b0a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0c0b0a]">
        <Icon icon={WebIcon} size={18} />
        <span lang={now} dir="auto" className="max-w-[9rem] truncate">{current?.own ?? now}</span>
        <Icon icon={ChevronDownIcon} size={16} className={open ? "rotate-180 transition-transform" : "transition-transform"} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12}
          className="z-50 w-[min(340px,calc(100vw-24px))] rounded-2xl border border-[#dcdcdc] bg-white p-2 text-[#0c0b0a] shadow-[0_18px_44px_rgb(12_11_10/0.18)]">
          <label className="relative block">
            <span className="sr-only">{t("onboarding.language.search")}</span>
            <Icon icon={SearchIcon} size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#595959]" />
            <input type="search" value={find} onChange={(e) => { setFind(e.target.value); }} placeholder={t("onboarding.language.search")} autoComplete="off"
              className="h-11 w-full rounded-xl border border-transparent bg-[#f4f4f4] pr-3 pl-10 text-[15px] text-[#0c0b0a] placeholder:text-[#595959] focus:border-[#0c0b0a] focus:outline-none" />
          </label>
          <div role="group" aria-label={t("onboarding.language.label")} className="mt-2 max-h-[min(392px,56vh)] overflow-y-auto overscroll-contain">
            {found.map(({ code, own, english }) => (
              <button key={code} type="button" lang={code} aria-pressed={code === now} onClick={() => { choose(code); setOpen(false); setFind(""); }}
                className={`grid min-h-11 w-full grid-cols-[1fr_auto_18px] items-center gap-3 rounded-xl px-3 text-left text-[15px] hover:bg-[#f4f4f4] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0c0b0a] ${code === now ? "bg-[#ffd02e]/35 font-medium" : ""}`}>
                <span dir="auto" className="text-left">{own}</span>
                <span lang="en" className="text-sm font-normal text-[#595959]">{own === english ? "" : english}</span>
                <Icon icon={TickIcon} size={18} strokeWidth={2} className={code === now ? "" : "opacity-0"} />
              </button>
            ))}
            {found.length === 0 ? <p role="status" className="px-3 py-4 text-[15px] text-[#595959]">{t("onboarding.language.none")}</p> : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
