"use client";
import { useT } from "@maple/i18n";
import { SIGN_UP } from "../destinations.ts";
import { labelOf, PHONE_GROUPS } from "./links.ts";

export function PhoneMenu({ onPick }: { readonly onPick: () => void }) {
  const t = useT();
  return (
    <div className="nv-mob" id="nv-phone">
      <nav aria-label={t("landing.nav.site")}>
        {PHONE_GROUPS.map(({ title, links }) => (
          <section key={title}>
            <div className="nv-group">{t(`landing.nav.${title}`)}</div>
            <ul>{links.map(({ item, href }) => <li key={item}><a href={href} onClick={onPick}>{t(labelOf(item))}</a></li>)}</ul>
          </section>
        ))}
        <a className="nv-big hover:bg-sunlit!" href={SIGN_UP} onClick={onPick}>{t("landing.add")}</a>
      </nav>
    </div>
  );
}
