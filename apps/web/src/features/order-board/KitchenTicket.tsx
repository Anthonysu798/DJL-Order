// The kitchen ticket (specs/08 §4.8): one order on 80 mm paper, printed by the browser. Never the customer's phone or
// address. Item names and notes are customer and restaurant text, set as text nodes only.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { Button, PrinterIcon } from "@maple/ui";
import { useEffect, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { itemsByPerson } from "./itemsByPerson.ts";
import { optionAllergenLines } from "./optionAllergens.ts";

const MM_PER_PX = 25.4 / 96;
const Rule = () => <div aria-hidden className="my-1.5 border-t border-dashed border-black" />;
const Pair = ({ left, right }: { readonly left: string; readonly right: string }) => <p className="flex justify-between gap-3"><span>{left}</span><span className="text-right">{right}</span></p>;

function TicketItem({ item: i }: { readonly item: BoardOrder["items"][number] }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="flex gap-2">
      <span className="w-6 shrink-0 text-[13px] font-bold">{i.quantity}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold">{i.name}</p>
        {i.options.map((o, n) => <p key={n}>- {o}</p>)}
        {optionAllergenLines(i, t, locale).map((line) => <p key={line} className="font-bold">{line}</p>)}
        {i.instructions ? <p>{t("board.ticket.note")}: {i.instructions}</p> : null}
      </div>
    </li>
  );
}

export function Ticket({ order, timeZone, ref }: { readonly order: BoardOrder; readonly timeZone: string; readonly ref?: Ref<HTMLDivElement> }) {
  const t = useT();
  const locale = useLocale();
  const clock = (iso: string) => formatClock(new Date(iso), locale, timeZone);
  return (
    <div ref={ref} data-kitchen-ticket aria-hidden className="fixed top-0 -left-[200mm] w-[80mm] bg-white p-[4mm] font-mono text-[11px] leading-[1.45] break-words text-black print:static">
      <p className="flex justify-between gap-3 text-[15px] font-bold"><span>{t("board.ticket.title")}</span><span>{order.short_code}</span></p>
      {order.test_order ? <p className="font-bold">{t("board.ticket.test")}</p> : null}
      <p className="text-[13px] font-bold">
        {t(`board.ticket.${order.fulfillment_type}`)}{order.promised_ready_at ? ` · ${t("board.ticket.ready", { time: clock(order.promised_ready_at) })}` : ""}
      </p>
      <Pair left={order.customer_label} right={t(`board.channel.${order.channel}`)} />
      <Rule />
      <div className="flex flex-col gap-2.5">
        {itemsByPerson(order).map((bag) => (
          <div key={bag.name ?? ""}>
            {bag.name ? <p className="mb-1 border-b border-black text-[14px] font-bold">{t("board.card.forPerson", { name: bag.name })}</p> : null}
            <ul className="flex flex-col gap-1.5">{bag.items.map((i) => <TicketItem key={i.order_item_id} item={i} />)}</ul>
          </div>
        ))}
      </div>
      {order.allergy_flag || order.kitchen_note ? (
        <p className={order.allergy_flag ? "mt-2 border-2 border-black p-1.5 text-[13px] font-bold" : "mt-2"}>
          {order.allergy_flag ? `!! ${t("board.ticket.allergy")}` : t("board.ticket.note")}{order.kitchen_note ? `: ${order.kitchen_note}` : ""}
        </p>
      ) : null}
      <p className="mt-2 text-[13px] font-bold">{t(order.cutlery ? "board.kitchen.cutlery" : "board.kitchen.noCutlery")}</p>
      <Rule />
      <Pair left={t("board.ticket.paid")} right={formatCents(order.total_cents, locale)} />
      <Pair left={t("board.ticket.placed", { time: clock(order.placed_at) })} right={order.accepted_at ? t("board.ticket.accepted", { time: clock(order.accepted_at) }) : ""} />
    </div>
  );
}

/** Puts the ticket on the page, sizes the paper to it, prints, and takes both away again. */
function PrintJob({ order, timeZone, onDone }: { readonly order: BoardOrder; readonly timeZone: string; readonly onDone: () => void }) {
  const ticket = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    const height = Math.ceil((ticket.current?.getBoundingClientRect().height ?? 0) * MM_PER_PX) + 4;
    const paper = new CSSStyleSheet();
    paper.replaceSync(`@page { size: 80mm ${Math.max(height, 60)}mm; margin: 0; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, paper];
    const finish = () => done.current();
    window.addEventListener("afterprint", finish);
    const id = window.setTimeout(() => window.print(), 0);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("afterprint", finish);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== paper);
    };
  }, []);
  return createPortal(<Ticket ref={ticket} order={order} timeZone={timeZone} />, document.body);
}

export function PrintTicket({ order, timeZone }: { readonly order: BoardOrder; readonly timeZone: string }) {
  const t = useT();
  const [printing, setPrinting] = useState(false);
  return (
    <>
      <Button variant="ghost" flush="start" size="sm" icon={PrinterIcon} onClick={() => setPrinting(true)}>{t("board.ticket.print")}<span className="sr-only"> {order.short_code}</span></Button>
      {printing ? <PrintJob order={order} timeZone={timeZone} onDone={() => setPrinting(false)} /> : null}
    </>
  );
}
