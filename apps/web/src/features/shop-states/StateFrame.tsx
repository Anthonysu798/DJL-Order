// The layout the four screens share (the design's sign-in family): wordmark, the words, small print, and a food photo
// beside them. Inside the customer frame, <main data-bare> hides the rail and the bars, as the design draws these
// screens alone. Outside it (the app's not-found and error files, which every area of the site shows) the screen brings
// its own root and its links are full page loads, so the next page starts clean with the words of its own area.
"use client";
import { useT } from "@maple/i18n";
import { Icon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { STATE_PHOTO_SIZES, STATE_PHOTOS, type StatePhotoName } from "./statePhotos.ts";
import "./styles/states.css";

/** The place in the entrance: each part rises a beat after the one above it. */
export const beat = (i: number): CSSProperties => ({ "--i": i } as CSSProperties);

/** A link on this site: client navigation inside the customer frame, a full load outside it. */
export function StateLink({ plain, href, className, style, children }: { readonly plain: boolean; readonly href: string; readonly className?: string; readonly style?: CSSProperties; readonly children: ReactNode }) {
  if (plain) return <a href={href} className={className} style={style}>{children}</a>;
  return <Link href={href} className={className} style={style}>{children}</Link>;
}

export function StateIcon({ icon }: { readonly icon: IconGlyph }) {
  return <span className="ss-ic" aria-hidden="true"><Icon icon={icon} className="i" /></span>;
}

/** The small reference under the buttons, for support. On a page whose area did not load these words, the code alone. */
export function StateRef({ code, order }: { readonly code: string; readonly order: number }) {
  const t = useT();
  const words = t("gate.ref", { code });
  return <p className="ss-ref rise" style={beat(order)}>{words === "gate.ref" ? code : words}</p>;
}

function SmallPrint({ plain }: { readonly plain: boolean }) {
  const t = useT();
  const place = t("gate.place");
  // The page for restaurants loads only its own words; if it fails, the error screen goes without this line.
  if (place === "gate.place") return null;
  return (
    <footer className="ss-ft">
      <span>{place}</span><span className="sp" />
      <StateLink plain={plain} href="/legal/terms">{t("shop.shell.terms")}</StateLink>
      <StateLink plain={plain} href="/legal/privacy">{t("shop.shell.privacy")}</StateLink>
    </footer>
  );
}

export interface StateFrameProps {
  readonly photo: StatePhotoName;
  /** Rendered outside the customer frame: brings the kit's root class and fills the window. */
  readonly standalone: boolean;
  /** The screen reports a failure, so it is read out when it appears. */
  readonly alert?: boolean;
  readonly children: ReactNode;
}

export function StateFrame({ photo, standalone, alert = false, children }: StateFrameProps) {
  const t = useT();
  const picture = STATE_PHOTOS[photo];
  const screen = (
    <div className="ss">
      <div className="ss-l">
        <header className="ss-top"><StateLink plain={standalone} href="/" className="ss-wm">{t("common.appName")}</StateLink></header>
        <main id="main" data-bare="" className="ss-m"><div className="ss-in" role={alert ? "alert" : undefined}>{children}</div></main>
        <SmallPrint plain={standalone} />
      </div>
      <div className="ss-r" aria-hidden="true">
        <div className="ss-p">
          <img className="ss-ph" src={picture.src} srcSet={picture.srcSet} sizes={STATE_PHOTO_SIZES} width={picture.width} height={picture.height} alt="" decoding="async" />
        </div>
      </div>
    </div>
  );
  return standalone ? <div className="cx m-plain ss-alone">{screen}</div> : screen;
}
