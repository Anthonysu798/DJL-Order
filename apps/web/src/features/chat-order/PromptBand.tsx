// The band at the top of /chat: the offer and the "Open in …" buttons, then two rows of examples that drift past. The
// button stops and starts them (WCAG 2.2.2); they also stop under the pointer, and people who asked for less motion get
// one still row (styles/chat.css). The words arrive as props, already in the reader's language.
"use client";
import { Icon, PauseIcon, PlayIcon } from "@maple/ui";
import { useState, type ReactNode } from "react";
import { fromHalf, type Assistant } from "./chatOrderModel.ts";

export interface ShownAsk { readonly who: Assistant; readonly text: string }

interface Props {
  /** The title block, drawn by the page. */
  readonly head: ReactNode;
  /** The "Open in …" buttons, or the sentence that stands in for them. */
  readonly actions: ReactNode;
  readonly asks: readonly ShownAsk[];
  readonly labels: { readonly examples: string; readonly pause: string; readonly play: string };
}

/** One copy of a row. Each row holds two, so the second fills the gap the first leaves; only one is read out. */
function Track({ asks, label }: { readonly asks: readonly ShownAsk[]; readonly label?: string }) {
  return (
    <ul className="co-mq-t" aria-label={label} aria-hidden={label ? undefined : true}>
      {asks.map((a) => <li key={a.text} className="co-q"><i className={`co-lg ${a.who}`} aria-hidden="true" />{a.text}</li>)}
    </ul>
  );
}

export function PromptBand({ head, actions, asks, labels }: Props) {
  const [running, setRunning] = useState(true);
  const second = fromHalf(asks);
  return (
    <section className="co-band rise" aria-labelledby="co-title">
      <div className="co-band-top">
        {head}
        <div className="co-open">
          {actions}
          <button type="button" className="rnd press co-mq-b" aria-label={running ? labels.pause : labels.play} onClick={() => setRunning((v) => !v)}>
            <Icon icon={running ? PauseIcon : PlayIcon} className="i s" />
          </button>
        </div>
      </div>
      <div className={running ? "co-mq" : "co-mq paused"}>
        <div className="co-mq-row"><Track asks={asks} label={labels.examples} /><Track asks={asks} /></div>
        <div className="co-mq-row rev" aria-hidden="true"><Track asks={second} /><Track asks={second} /></div>
      </div>
    </section>
  );
}
