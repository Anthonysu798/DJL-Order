// The bar that stays at the top (layout after a 21st.dev section the owner picked; words, links and code are ours).
"use client";
import { LOCALE_NAMES, isLocale, useT } from "@maple/i18n";
import { PAGE_LANGUAGES } from "@maple/i18n/openings";
import { GlobeIcon, Icon } from "@maple/ui";
import type { KeyboardEvent, ReactNode } from "react";
import { SIGN_IN, SIGN_UP } from "../destinations.ts";
import { Said, useOpening } from "../opening/index.ts";
import { LanguageMenu } from "./LanguageMenu.tsx";
import type { PanelKey } from "./links.ts";
import { NavPanel } from "./NavPanel.tsx";
import { PhoneMenu } from "./PhoneMenu.tsx";
import { fromKeyboard, triggerKeys, useNavMenus, type NavMenus } from "./useNavMenus.ts";
import "../styles/nav.css";

const SHORT: Readonly<Record<string, string>> = { "en-CA": "EN", "fr-CA": "FR", "zh-Hans": "简", "zh-Hant": "繁" };

function Trigger({ k, menus, children }: { readonly k: PanelKey; readonly menus: NavMenus; readonly children: ReactNode }) {
  const open = menus.panel === k && !menus.closing;
  return (
    <button type="button" className={`nv-link ${open ? "on" : ""}`} data-nv={k} aria-expanded={open} aria-controls={open ? "nv-pop" : undefined} onMouseLeave={menus.leave}
      onMouseEnter={() => { if (matchMedia("(hover: hover)").matches) menus.show(k); }} onKeyDown={(e) => { triggerKeys(e, k, menus.show); }}
      onClick={(e) => { if (open && fromKeyboard(e)) menus.hide(); else menus.show(k); }}>{children}</button>
  );
}

export function SiteNav() {
  const t = useT(), menus = useNavMenus(), { code, draft } = useOpening();
  const phone = menus.sheet === "phone", languages = menus.sheet === "languages";
  const name = isLocale(code) ? LOCALE_NAMES[code] : (PAGE_LANGUAGES.find((l) => l.code === code)?.own ?? code);
  const escape = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    document.querySelector<HTMLElement>(".nv [aria-expanded='true']")?.focus();
    menus.hide(); menus.closeSheet();
  };
  return (
    <header className="nv" onKeyDown={escape}>
      <div className="nv-glass" aria-hidden />
      <nav className="nv-bar" aria-label={t("landing.nav.site")}>
        <a className="nv-logo" href="#top">DJL Order</a>
        <div className="nv-right">
          <div className="nv-links">
            <Trigger k="how" menus={menus}><Said line="how" /></Trigger>
            {/* Lines that exist only in the site's own languages step aside for a drafted one. */}
            {draft ? null : <Trigger k="owners" menus={menus}>{t("landing.nav.owners")}</Trigger>}
            <a className="nv-link" href="#keep" onMouseEnter={menus.hide}><Said line="keep" /></a>
            {draft ? null : <a className="nv-link late" href="#agents" onMouseEnter={menus.hide}>{t("landing.nav.assistants")}</a>}
            <a className="nv-link late" href="#questions" onMouseEnter={menus.hide}><Said line="questions" /></a>
          </div>
          <span className="nv-rule" />
          <div className="nv-acct">
            <button type="button" className="nv-link nv-globe" onClick={() => { menus.toggle("languages"); }} aria-expanded={languages} aria-label={t("landing.nav.language", { name })}><Icon icon={GlobeIcon} size={20} strokeWidth={1.5} className="flex-none" />{SHORT[code] ?? code.toUpperCase()}</button>
            <a className="nv-link nv-sign" href={SIGN_IN}><Said line="signIn" /></a>
            <a className="nv-cta" href={SIGN_UP}><Said line="add" /></a>
          </div>
          <button type="button" className={`nv-tog ${phone ? "on" : ""}`} onClick={() => { menus.toggle("phone"); }} aria-expanded={phone} aria-controls={phone ? "nv-phone" : undefined} aria-label={t(phone ? "landing.nav.close" : "landing.nav.open")}>
            <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden><rect x="1" y="7.5" width="14" height="1.2" rx=".6" /><rect x="1" y="7.5" width="14" height="1.2" rx=".6" /></svg>
          </button>
        </div>
      </nav>
      {menus.panel ? <NavPanel panel={menus.panel} menus={menus} /> : null}
      {phone ? <PhoneMenu onPick={menus.closeSheet} /> : null}
      {languages ? <LanguageMenu onPick={() => { document.querySelector<HTMLElement>(".nv-globe")?.focus(); menus.closeSheet(); }} /> : null}
    </header>
  );
}
