// The frame every account settings page sits in (the approved Web-Settings boards): the title with the round badge,
// the menu of the six pages and the content column. Each page is a route of its own, so the menu is links; on a narrow
// screen it is a row of pills that scrolls sideways, and the open one is brought into view.
"use client";
import { useT } from "@maple/i18n";
import { Icon, UserIcon } from "@maple/ui";
import Link from "next/link";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useCustomer } from "../shop-shell/index.ts";
import { initialsOf, SETTINGS_TABS, whoLine, type SettingsTab } from "./settingsNav.ts";
import "./styles/settings.css";

export interface SettingsFrameProps { readonly current: SettingsTab; readonly children: ReactNode }

// Going from one settings page to the next mounts the frame again, and so does a page's loading state giving way to
// the page. The title and the menu rise only the first time in a visit, so they stand still while the content changes.
// The markup is the same every time (the server cannot know); the second frame is told to stand still before it is
// painted, through an attribute the stylesheet reads.
let shown = false;

/** The title block. While the frame does not know yet who is signed in, the badge and the line are placeholders. */
function Head() {
  const t = useT();
  const customer = useCustomer();
  const initials = customer ? initialsOf(customer.name, customer.email_masked) : "";
  const who = customer ? whoLine(customer.name, customer.email_masked) : "";
  return (
    <>
      {customer === undefined
        ? <span className="sk c wb-pg-avsk" aria-hidden="true" />
        : <span className="wb-pg-av" aria-hidden="true">{initials || <Icon icon={UserIcon} className="i" />}</span>}
      <div>
        <h1>{t("profile.frame.title")}</h1>
        {customer === undefined ? <p className="sk t wb-pg-whosk" aria-hidden="true" /> : who ? <p>{who}</p> : null}
      </div>
    </>
  );
}

export function SettingsFrame({ current, children }: SettingsFrameProps) {
  const t = useT();
  const page = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const rose = useRef(false); // this frame is the one that rose (an effect can run twice in development)
  useLayoutEffect(() => {
    if (!shown) { shown = true; rose.current = true; }
    else if (!rose.current) page.current?.setAttribute("data-still", "");
  }, []);
  // On a phone the menu is wider than the screen: centre the open page's pill.
  useLayoutEffect(() => {
    const row = nav.current;
    const on = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !on || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [current]);
  return (
    <main id="main" className="main">
      <div ref={page} className="wb-pg">
        <header className="wb-pg-h wb-pg-hs rise"><Head /></header>
        <div className="wb-set">
          <nav ref={nav} className="wb-tabs rise" aria-label={t("profile.frame.nav")}>
            {SETTINGS_TABS.map((tab) => (
              <Link key={tab.key} href={tab.href} className={tab.key === current ? "wb-tab on" : "wb-tab"} aria-current={tab.key === current ? "page" : undefined}>
                <Icon icon={tab.icon} className="i" />
                <span>{t(tab.label)}</span>
              </Link>
            ))}
          </nav>
          <div className="wb-pane rise">{children}</div>
        </div>
      </div>
    </main>
  );
}
