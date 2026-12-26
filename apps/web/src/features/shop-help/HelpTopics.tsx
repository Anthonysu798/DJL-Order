// The nine topics. A topic is a button that shows its answers below; pressing it again puts the common questions back.
"use client";
import { useT } from "@maple/i18n";
import { Icon } from "@maple/ui";
import { TOPICS, type TopicKey } from "./helpTopics.ts";

interface Props { readonly chosen: TopicKey | null; readonly onPick: (topic: TopicKey | null) => void }

export function HelpTopicGrid({ chosen, onPick }: Props) {
  const t = useT();
  return (
    <div className="hp-tg" role="group" aria-label={t("help.topics")}>
      {TOPICS.map((topic, i) => {
        const on = chosen === topic.key;
        const className = `hp-tp${topic.urgent ? " hot" : ""}${i === TOPICS.length - 1 ? " last" : ""}`;
        return (
          <button key={topic.key} type="button" className={className} aria-pressed={on} onClick={() => onPick(on ? null : topic.key)}>
            <span className="ic"><Icon icon={topic.icon} className="i" /></span>
            <span className="hp-tp-t"><b>{t(`help.topic.${topic.key}.label`)}</b><span>{t(`help.topic.${topic.key}.sub`)}</span></span>
          </button>
        );
      })}
    </div>
  );
}
