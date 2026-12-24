// Fourteen questions in three topics, with a search. Every answer is in the page from the start, whichever one is open, and again as
// facts for search engines and assistants (facts.ts).
"use client";
import { useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { useId, useState } from "react";
import { ALL_QUESTIONS, TOPIC_ORDER, TOPICS, type Question, type Topic } from "./questions.ts";

function Answer({ q, on, shown, onFlip }: { readonly q: Question; readonly on: boolean; readonly shown: boolean; readonly onFlip: () => void }) {
  const t = useT(), id = useId();
  return (
    <div className={cn("qa rounded-[16px]", on ? "bg-coal text-white" : "bg-mist text-coal", !shown && "hidden")}>
      <h3 className="text-[clamp(19px,1.55cqi,22px)] leading-[1.3] font-medium">
        <button type="button" onClick={onFlip} aria-expanded={on} aria-controls={id} className={cn("flex min-h-19 w-full items-center justify-between gap-6 rounded-[16px] px-[clamp(16px,1.9cqi,28px)] py-3.5 text-left", !on && "hover:bg-[#e2e2e2]")}>
          <span>{t(`landing.qa.${q}.q`)}</span>
          <svg className={cn("turn flex-none", on && "rotate-45")} aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M12 4V20M20 12H4" /></svg>
        </button>
      </h3>
      <div id={id} className={cn("fold grid", on ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]")}>
        <div className="min-h-0 overflow-hidden"><p className="box-content max-w-[640px] px-[clamp(16px,1.9cqi,28px)] pb-7 text-[clamp(17px,1.35cqi,19px)] leading-[1.55]">{t(`landing.qa.${q}.a`)}</p></div>
      </div>
    </div>
  );
}

export function Questions() {
  const t = useT(), field = useId();
  const [topic, setTopic] = useState<Topic>("costs"), [open, setOpen] = useState<Question | null>("cost"), [find, setFind] = useState("");
  const match = (word: string) => ALL_QUESTIONS.filter((q) => `${t(`landing.qa.${q}.q`)} ${t(`landing.qa.${q}.a`)}`.toLowerCase().includes(word));
  // One Han character already means something; in other scripts two letters do.
  const wordOf = (text: string) => { const w = text.trim().toLowerCase(); return w.length > 1 || /\p{Script=Han}/u.test(w) ? w : ""; };
  const word = wordOf(find), hits = word ? match(word) : null, shown: readonly Question[] = hits ?? TOPICS[topic];
  const look = (text: string) => { setFind(text); const w = wordOf(text); setOpen(w ? (match(w)[0] ?? null) : TOPICS[topic][0]); };
  const choose = (next: Topic) => { setTopic(next); setFind(""); setOpen(TOPICS[next][0]); };
  return (
    <section id="questions" className="lp-pad border-t border-[#e2e2e2] bg-white py-[clamp(76px,7.1cqi,102px)]">
      <div className="mx-auto flex max-w-[1264px] flex-wrap items-start gap-x-[clamp(40px,6cqi,96px)] gap-y-8">
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-6">
          <h2 className="lp-title">{t("landing.qa.title")}</h2>
          <div className="flex flex-col gap-2 text-[16px]">
            <div className="flex justify-between gap-4"><label htmlFor={field} className="font-medium">{t("landing.qa.search")}</label><span aria-live="polite" className="text-graphite">{hits ? t("landing.qa.found", { count: hits.length }) : ""}</span></div>
            <span className="relative block">
              <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#595959" strokeWidth="1.75" strokeLinecap="round" className="absolute top-4.25 left-4.5"><path d="M17 17L21 21" /><path d="M19 11C19 6.58 15.42 3 11 3C6.58 3 3 6.58 3 11C3 15.42 6.58 19 11 19C15.42 19 19 15.42 19 11Z" /></svg>
              <input id={field} className="seek h-14 w-full rounded-[14px] border-[1.5px] border-[#8a8a8a] bg-white pr-4 pl-13 text-[18px]" type="search" value={find} onChange={(e) => { look(e.target.value); }} placeholder={t("landing.qa.hint")} />
            </span>
          </div>
        </div>
        <div className="flex min-w-0 flex-[2_1_min(520px,100%)] flex-col gap-5">
          <div role="group" aria-label={t("landing.qa.topics")} className="relative grid grid-cols-3 rounded-[14px] bg-fog p-1 text-[clamp(15px,1.3cqi,17px)] font-medium">
            <span aria-hidden className={cn("slide absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-[10px] bg-white shadow-[0_1px_3px_rgb(0_0_0/0.16)]", hits && "opacity-0")} style={{ transform: `translateX(${TOPIC_ORDER.indexOf(topic) * 100}%)` }} />
            {TOPIC_ORDER.map((k) => <button key={k} type="button" onClick={() => { choose(k); }} aria-pressed={!hits && k === topic} className={cn("relative min-h-12 px-1 leading-tight", !hits && k === topic ? "text-coal" : "text-graphite")}>{t(`landing.qa.topic.${k}`)}</button>)}
          </div>
          <div data-m="answers" className="flex flex-col gap-2">{ALL_QUESTIONS.map((q) => <Answer key={q} q={q} on={q === open} shown={shown.includes(q)} onFlip={() => { setOpen(q === open ? null : q); }} />)}</div>
          {hits?.length === 0 ? <p className="rounded-[16px] bg-mist px-7 py-6 text-[19px]">{t("landing.qa.none")}</p> : null}
        </div>
      </div>
    </section>
  );
}
