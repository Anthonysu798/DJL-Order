// Practice order (specs/08 §3 step 9): the real order ticket, sheets and keypad with a made-up order, so the first real
// one is not the first time. Nothing here is an order: it lives in this component only and the code is always 1234.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button } from "@maple/ui";
import { useReducer, useState } from "react";
import { useNow } from "../clock/index.ts";
import { AcceptSheet } from "./AcceptSheet.tsx";
import { BoardCard } from "./BoardCard.tsx";
import type { BoardAction } from "./boardApi.ts";
import type { SheetKind } from "./CardActions.tsx";
import { playChime } from "./chime.ts";
import { Keypad } from "./Keypad.tsx";
import { KEYPAD_START, keypadReducer, type KeypadEvent } from "./pickupKeypad.ts";

export const PRACTICE_CODE = "1234";
const MINUTE = 60_000;
const ID = "00000000-0000-7000-8000-00000000f1e1";

function practiceOrder(now: number, words: { customer: string; drink: string; option: string; snack: string }): BoardOrder {
  const item = (n: number, name: string, options: string[]) => ({ order_item_id: `00000000-0000-7000-8000-00000000f1e${n}`, name, quantity: 1, options, option_allergens: options.map(() => []), instructions: null, for_person: null });
  return {
    order_id: ID, store_id: ID, short_code: "TRY-123", version: 0, status: "PLACED", payment_status: "AUTHORIZED", pos_status: "NONE", fulfillment_type: "PICKUP", channel: "CHATGPT",
    customer_label: words.customer, items: [item(2, words.drink, [words.option]), item(3, words.snack, [])], item_count: 2, kitchen_note: null, allergy_flag: false, cutlery: false,
    total_cents: 1693, subtotal_cents: 1398, placed_at: new Date(now).toISOString(), accept_deadline_at: new Date(now + 10 * MINUTE).toISOString(),
    accepted_at: null, promised_ready_at: null, prep_adjustments: 0, cancel_requested: false, test_order: true, delivery: null, messages: 0,
  };
}

function chime() {
  try { playChime(new AudioContext()); } catch { /* no audio on this device: the practice still works */ }
}

export function PracticeOrder({ timeZone, done, onFinished }: { readonly timeZone: string; readonly done: boolean; readonly onFinished: () => void }) {
  const t = useT();
  const nowMs = useNow(0);
  const [order, setOrder] = useState<BoardOrder | null>(null);
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [keypad, dispatch] = useReducer(keypadReducer, KEYPAD_START);

  if (!order) {
    const start = () => {
      chime();
      dispatch({ type: "clear" });
      setOrder(practiceOrder(Date.now(), { customer: t("board.practice.customer"), drink: t("board.practice.drink"), option: t("board.practice.option"), snack: t("board.practice.snack") }));
    };
    return <Button variant={done ? "secondary" : "primary"} onClick={start}>{t(done ? "board.practice.again" : "onboarding.submit.testAction")}</Button>;
  }
  const move = (over: Partial<BoardOrder>) => { setSheet(null); setOrder({ ...order, ...over }); };
  const run = (a: BoardAction) => {
    if (a.kind === "ready") move({ status: "READY" });
    if (a.kind === "preparing") move({ status: "PREPARING" });
  };
  const onKey = (e: KeypadEvent) => {
    dispatch(e);
    if (e.type !== "submit" || keypad.digits.length !== PRACTICE_CODE.length) return;
    const right = keypad.digits === PRACTICE_CODE;
    dispatch({ type: "result", result: right ? { result: "VERIFIED" } : { result: "WRONG_CODE", attempts_left: 4 } });
    if (right) onFinished();
  };
  const hint = order.status === "PLACED" ? "accept" : order.status === "READY" ? (keypad.phase === "verified" ? "done" : "code") : "ready";
  return (
    <div className="flex max-w-md flex-col gap-3">
      <p role="status" className="text-[15px] font-medium text-ink">{t(`board.practice.${hint}`)}</p>
      {order.status === "READY" ? (
        <div className="m-paper rounded-md p-5"><Keypad state={keypad} nowMs={nowMs} timeZone={timeZone} code={order.short_code} onEvent={onKey} /></div>
      ) : (
        <BoardCard order={order} nowMs={nowMs} timeZone={timeZone} busy={false} pulse={false} onOpen={setSheet} onRun={run} />
      )}
      {sheet && sheet !== "accept" ? <p role="alert" className="text-sm text-ink-muted">{t("board.practice.notNow")}</p> : null}
      {sheet === "accept" ? (
        <AcceptSheet order={order} initialPrep={15} busy={false} onClose={() => setSheet(null)}
          onConfirm={(prep) => move({ status: "ACCEPTED", accepted_at: new Date().toISOString(), promised_ready_at: new Date(Date.now() + prep * MINUTE).toISOString() })} />
      ) : null}
    </div>
  );
}
