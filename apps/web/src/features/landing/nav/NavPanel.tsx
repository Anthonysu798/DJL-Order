// The drop-down under the bar. Its height follows the panel, and the columns slide towards the button you moved to.
"use client";
import { useT } from "@maple/i18n";
import { cn, GoIcon, Icon } from "@maple/ui";
import { labelOf, PANELS, type PanelKey } from "./links.ts";
import { panelKeys, type NavMenus } from "./useNavMenus.ts";

export function NavPanel({ panel, menus }: { readonly panel: PanelKey; readonly menus: NavMenus }) {
  const t = useT();
  const { noted, plain, height } = PANELS[panel];
  return (
    <div id="nv-pop" className={cn("nv-pop", menus.closing && "shut")} style={{ height }} onMouseEnter={menus.stay} onMouseLeave={menus.leave} onKeyDown={panelKeys}>
      <nav key={panel} aria-label={t(`landing.nav.${panel}`)} className={`nv-in ${menus.slide}`}>
        <div className="nv-grid">
          {noted.map((column) => (
            <div key={column[0]?.item} className="nv-col">
              {column.map(({ item, href }) => (
                <a key={item} className="nv-item" href={href} onClick={menus.hide}><span className="nv-t b">{t(`landing.nav.item.${item}`)}</span><span className="nv-d whitespace-pre-line">{t(`landing.nav.note.${item}`)}</span></a>
              ))}
            </div>
          ))}
          <div className="nv-col plain">{plain.map(({ item, href }) => <a key={item} className="nv-item" href={href} onClick={menus.hide}><span className="nv-t">{t(labelOf(item))}</span></a>)}</div>
        </div>
        {panel === "how" ? (
          <a className="nv-foot" href="#numbers" onClick={menus.hide}><span><b>{t("landing.nav.fresh")}</b>{t("landing.nav.item.stand")}</span><span>{t("landing.see")} <Icon icon={GoIcon} size={18} strokeWidth={1.5} className="flex-none" /></span></a>
        ) : null}
      </nav>
    </div>
  );
}
