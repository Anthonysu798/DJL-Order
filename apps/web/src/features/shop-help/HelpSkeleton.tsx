// What /help shows while it loads: the same header, headline, nine topic tiles and search field, as grey shapes.
"use client";
import { useT } from "@maple/i18n";
import "./styles/help.css";

const TILES = 9;

export function HelpSkeleton() {
  const t = useT();
  return (
    <main id="main" className="main hp" data-fill="" aria-busy="true">
      <div className="hp-chat">
        <p className="cx-sr" role="status">{t("help.loading")}</p>
        <div className="hp-hd" aria-hidden="true">
          <span className="sk" style={{ width: 40, height: 40 }} />
          <div className="hp-ti"><span className="sk t" style={{ width: 72, height: 18 }} /><span className="sk t" style={{ width: "min(320px, 60%)", marginTop: 8 }} /></div>
        </div>
        <div className="hp-th" aria-hidden="true">
          <div className="hp-in">
            <div className="hp-sk-hero"><span className="sk t" style={{ width: "min(340px, 80%)", height: 30 }} /><span className="sk t" style={{ width: "min(300px, 70%)" }} /></div>
            <div className="hp-tg">{Array.from({ length: TILES }, (_, i) => <span key={i} className={i === TILES - 1 ? "sk hp-sk-tile last" : "sk hp-sk-tile"} />)}</div>
          </div>
        </div>
        <div className="hp-cw" aria-hidden="true"><div className="hp-cw-in"><span className="sk" style={{ height: 56, borderRadius: 22 }} /></div></div>
      </div>
      <div className="hp-side" aria-hidden="true">
        <span className="sk t" style={{ width: 120 }} />
        <span className="sk" style={{ height: 124, borderRadius: 16 }} />
        <span className="sk t" style={{ width: 96 }} />
        <span className="sk" style={{ height: 96, borderRadius: 16 }} />
      </div>
    </main>
  );
}
