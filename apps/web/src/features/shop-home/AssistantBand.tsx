// "Rather just ask?": ordering from a chat. The two links are real (set once the app is listed with each assistant);
// one that is not set is not drawn, and with neither the band says so instead of linking nowhere. The moving rows are
// examples of what a person can type; they can be paused (WCAG 2.2.2), stop under the pointer, and do not move at all
// for a person who asked for less motion (feed.css).
"use client";
import { useT } from "@maple/i18n";
import { Icon, PauseIcon, PlayIcon } from "@maple/ui";
import { useState, type CSSProperties } from "react";

export interface AssistantLinks { readonly chatgpt: string | null; readonly claude: string | null }

type Who = "gpt" | "cld";
const ASKS = [["gpt", "one"], ["cld", "two"], ["gpt", "three"], ["cld", "four"], ["cld", "five"], ["gpt", "six"], ["cld", "seven"], ["gpt", "eight"]] as const;
/** The second row is the same examples, started half-way along, so the two rows never line up. */
const SECOND = [...ASKS.slice(4), ...ASKS.slice(0, 4)];

/** One run of the examples. `copy` is the second run that fills the gap as the first one leaves: it is there for the eye only. */
function Track({ asks, copy = false }: { readonly asks: readonly (readonly [Who, (typeof ASKS)[number][1]])[]; readonly copy?: boolean }) {
  const t = useT();
  return (
    <ul className={copy ? "fd-mq-t fd-mq-copy" : "fd-mq-t"} aria-hidden={copy ? true : undefined}>
      {asks.map(([who, key]) => (
        <li key={key} className="fd-q">
          <i className={`fd-mark ${who}`} role="img" aria-label={t(who === "gpt" ? "feed.band.chatgpt" : "feed.band.claude")} />{t(`feed.asks.${key}`)}
        </li>
      ))}
    </ul>
  );
}

export function AssistantBand({ links }: { readonly links: AssistantLinks }) {
  const t = useT();
  const [running, setRunning] = useState(true);
  return (
    <section className="sec fd-band rise" style={{ "--i": 6 } as CSSProperties} aria-labelledby="fd-band-title">
      <div className="fd-band-top">
        <div className="fd-band-tx">
          <h2 id="fd-band-title">{t("feed.band.title")}</h2>
          <p>{t("feed.band.lead")}</p>
        </div>
        <div className="fd-band-acts">
          {links.chatgpt ? <a className="fd-ai gpt" href={links.chatgpt} rel="noreferrer"><i className="fd-mark gpt" aria-hidden="true" />{t("shop.home.openChatgpt")}</a> : null}
          {links.claude ? <a className="fd-ai cld" href={links.claude} rel="noreferrer"><i className="fd-mark cld" aria-hidden="true" />{t("shop.home.openClaude")}</a> : null}
          {links.chatgpt || links.claude ? null : <p className="m">{t("shop.home.assistantSoon")}</p>}
          <button type="button" className="rnd press fd-mq-tog" aria-label={t(running ? "feed.band.pause" : "feed.band.play")} onClick={() => setRunning((v) => !v)}>
            <Icon icon={running ? PauseIcon : PlayIcon} className="i s" />
          </button>
        </div>
      </div>
      <div className={running ? "fd-mq" : "fd-mq paused"} role="group" aria-label={t("feed.band.examples")}>
        <div className="fd-mq-row"><Track asks={ASKS} /><Track asks={ASKS} copy /></div>
        {/* The same examples again, so a screen reader is given them once. */}
        <div className="fd-mq-row rev" aria-hidden="true"><Track asks={SECOND} /><Track asks={SECOND} copy /></div>
      </div>
    </section>
  );
}
