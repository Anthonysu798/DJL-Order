// How an order travels: from the customer's assistant through DJL Order to the tablet and the bank. Two drawings, wide and tall.
"use client";
import { useT } from "@maple/i18n";
import { BankIcon, ChatGptIcon, ClaudeIcon, cn, GoogleGeminiIcon, Icon, TabletIcon, type IconGlyph } from "@maple/ui";
import { MARKS } from "../assistants.ts";

export type Asker = "claude" | "chatgpt" | "gemini";
const ASKERS: readonly { readonly key: Asker; readonly name: string; readonly icon: IconGlyph; readonly top: string; readonly left: string }[] = [
  { key: "claude", name: "Claude", icon: ClaudeIcon, top: "15%", left: "1.5%" }, { key: "chatgpt", name: "ChatGPT", icon: ChatGptIcon, top: "50%", left: "34.5%" }, { key: "gemini", name: "Gemini", icon: GoogleGeminiIcon, top: "85%", left: "67.5%" },
];
const WIDE = { box: "0 0 1200 320", wires: ["M212 48C360 48 348 160 500 160", "M212 160H500", "M212 272C360 272 348 160 500 160", "M700 160C852 160 840 90 988 90", "M700 160C852 160 840 230 988 230"], legs: ["w0", "w1", "w3", "w4"] } as const;
const TALL = { box: "0 0 340 398", wires: ["M58 78C58 128 170 112 170 160", "M170 78V160", "M282 78C282 128 170 112 170 160", "M170 232C170 282 86 266 86 314", "M170 232C170 282 254 266 254 314"], legs: ["nx0", "nx1", "nx3", "nx4"] } as const;

interface Part { readonly asker: Asker; readonly onPick: (k: Asker) => void }

function Wires({ of, asker }: { readonly of: typeof WIDE | typeof TALL; readonly asker: Asker }) {
  const [claude, chatgpt, gemini, tablet, bank] = of.wires, lit = (k: Asker) => (k === asker ? "#fff" : "#6b6966"), order = { x: -13, y: -9, width: 26, height: 18, rx: 4, fill: "#ffd02e" };
  return (
    <svg aria-hidden viewBox={of.box} className="absolute inset-0 size-full overflow-visible" fill="none" strokeWidth="2">
      <path className="wire" d={claude} stroke={lit("claude")} /><path className="wire" d={chatgpt} stroke={lit("chatgpt")} /><path className="wire" d={gemini} stroke="#6b6966" strokeDasharray="4 6" />
      <path className="wire" d={tablet} stroke="#6b6966" /><path className="wire" d={bank} stroke="#6b6966" />
      <rect className={`pk ${of.legs[0]} a`} {...order} /><rect className={`pk ${of.legs[1]} b`} {...order} /><rect className={`pk ${of.legs[2]} a2`} {...order} /><rect className={`pk ${of.legs[2]} b2`} {...order} />
      <circle className={`pk ${of.legs[3]} a2`} r="8" fill="#fff" /><circle className={`pk ${of.legs[3]} b2`} r="8" fill="#fff" />
    </svg>
  );
}

const edge = (k: Asker, on: boolean) => cn("border-[1.5px]", k === "gemini" ? "border-dashed border-wire" : on ? "border-white" : "border-wire", on ? "bg-white text-coal" : "bg-coal text-white");

function WideFlow({ asker, onPick }: Part) {
  const t = useT(), end = "absolute right-0 -mt-9.5 flex h-19 w-[17.6%] min-w-[172px] items-center gap-3.5 rounded-[16px] bg-soot px-4.5 text-[19px] leading-[1.25] font-medium";
  return (
    <div data-m="flow" className="flow-wide relative aspect-[1200/320] w-full">
      <Wires of={WIDE} asker={asker} />
      {ASKERS.map(({ key, name, icon, top }) => (
        <button key={key} type="button" onClick={() => { onPick(key); }} aria-pressed={key === asker} style={{ top }} className={cn(`tap node n-${key}`, "absolute left-0 -mt-9.5 flex h-19 w-[17.6%] min-w-[172px] items-center gap-3.5 rounded-[16px] px-4.5 text-left text-[19px] leading-[1.2] font-medium", edge(key, key === asker))}>
          {MARKS ? <Icon icon={icon} size={32} strokeWidth={1.5} className="mark flex-none" /> : null}
          <span>{name}{key === "gemini" ? <span className="block text-[15px] font-normal opacity-78">{t("landing.keep.notYet")}</span> : null}</span>
        </button>
      ))}
      <div className="hub absolute top-1/2 left-1/2 grid h-26 w-[16.7%] min-w-[172px] -translate-1/2 place-items-center rounded-[20px] bg-white text-[26px] font-semibold tracking-[-0.02em] text-coal">DJL Order</div>
      <div className={cn(end, "top-[28.1%]")}><Icon icon={TabletIcon} size={28} strokeWidth={1.5} className="flex-none" /><span className="flex flex-col">{t("landing.keep.tablet")}<span className="text-[15px] font-normal text-[#b5b2ae]">{t("landing.keep.order")}</span></span></div>
      <div className={cn(end, "top-[71.9%]")}><Icon icon={BankIcon} size={28} strokeWidth={1.5} className="flex-none" /><span className="flex flex-col">{t("landing.keep.bank")}<span className="text-[15px] font-normal text-[#b5b2ae]">{t("landing.keep.money")}</span></span></div>
    </div>
  );
}

function TallFlow({ asker, onPick }: Part) {
  const t = useT(), end = "absolute bottom-0 flex h-[21.1%] w-[48.5%] flex-col justify-center rounded-[16px] bg-soot px-3.5 text-[17px] leading-[1.25] font-medium";
  return (
    <div data-m="flow" className="flow-narrow relative mx-auto hidden aspect-[340/398] w-full max-w-[440px]">
      <Wires of={TALL} asker={asker} />
      {ASKERS.map(({ key, name, icon, left }) => (
        <button key={key} type="button" onClick={() => { onPick(key); }} aria-pressed={key === asker} style={{ left }} className={cn("tap absolute top-0 flex h-[18.1%] w-[31%] flex-col items-center justify-center gap-1 rounded-[16px] text-[16px] leading-[1.2] font-medium", edge(key, key === asker))}>
          {MARKS ? <Icon icon={icon} size={26} strokeWidth={1.5} className="flex-none" /> : null}{name}
        </button>
      ))}
      <div className="absolute inset-x-[22%] top-[40.2%] grid h-[18.1%] place-items-center rounded-[16px] bg-white text-[24px] font-semibold tracking-[-0.02em] text-coal">DJL Order</div>
      <div className={cn(end, "left-0")}>{t("landing.keep.tablet")}<span className="text-[15px] font-normal text-[#b5b2ae]">{t("landing.keep.order")}</span></div>
      <div className={cn(end, "right-0")}>{t("landing.keep.bank")}<span className="text-[15px] font-normal text-[#b5b2ae]">{t("landing.keep.moneyShort")}</span></div>
    </div>
  );
}

export function OrderFlow(props: Part) { return <><WideFlow {...props} /><TallFlow {...props} /></>; }
