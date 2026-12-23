// 4-digit pickup-code keypad (specs/08 §4.5, MRC-011): 56 px keys for greasy fingers, physical keys work too, and
// every outcome is words (tries left, locked until, handed over), not only colour.
"use client";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Button, cn } from "@maple/ui";
import type { KeyboardEvent } from "react";
import { CODE_LENGTH, lockExpired, type KeypadEvent, type KeypadState } from "./pickupKeypad.ts";

export interface KeypadProps {
  readonly state: KeypadState;
  readonly nowMs: number;
  readonly timeZone: string;
  readonly code: string;
  readonly onEvent: (e: KeypadEvent) => void;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
const key = "m-tnum grid min-h-14 place-items-center rounded-sm border border-line bg-surface font-display text-2xl font-medium text-ink transition-colors hover:border-line-strong disabled:opacity-40";

function Message({ state, nowMs, timeZone, code }: Omit<KeypadProps, "onEvent">) {
  const t = useT();
  const locale = useLocale();
  if (state.phase === "verified") return <p role="status" className="text-[15px] font-medium text-success">{t("board.pickup.verified", { code })}</p>;
  if (state.phase === "locked") {
    const time = state.lockedUntil ? formatClock(new Date(state.lockedUntil), locale, timeZone) : "—";
    return <p role="alert" className="text-[15px] text-danger" data-locked={lockExpired(state, nowMs) ? "expired" : "active"}>{t("board.pickup.locked", { time })}</p>;
  }
  if (state.phase === "wrong") return <p role="alert" className="text-[15px] text-danger">{t("board.pickup.wrong", { count: state.attemptsLeft ?? 0 })}</p>;
  if (state.phase === "checking") return <p role="status" className="text-[15px] text-ink-muted">{t("board.pickup.checking")}</p>;
  return <p className="text-[15px] text-ink-subtle">{t("board.pickup.hint")}</p>;
}

export function Keypad({ state, nowMs, timeZone, code, onEvent }: KeypadProps) {
  const t = useT();
  const typing = state.phase === "entry" || state.phase === "wrong";
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (/^\d$/.test(e.key)) onEvent({ type: "digit", digit: e.key });
    else if (e.key === "Backspace") onEvent({ type: "back" });
    else if (e.key === "Enter" && state.digits.length === CODE_LENGTH) { e.preventDefault(); onEvent({ type: "submit" }); }
  };
  return (
    <div className="flex flex-col gap-4" onKeyDown={onKey}>
      <div className="flex justify-center gap-3" role="group" aria-label={t("board.pickup.entered", { count: state.digits.length })}>
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <span key={i} aria-hidden className={cn("m-tnum grid size-14 place-items-center rounded-sm border-2 font-display text-3xl font-semibold text-ink",
            i < state.digits.length ? "border-accent" : "border-line-strong", state.phase === "wrong" && "border-danger")}>
            {state.digits[i] ?? ""}
          </span>
        ))}
      </div>
      <div aria-live="polite"><Message state={state} nowMs={nowMs} timeZone={timeZone} code={code} /></div>
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((d) => <button key={d} type="button" className={key} disabled={!typing} onClick={() => onEvent({ type: "digit", digit: d })}>{d}</button>)}
        <button type="button" className={cn(key, "text-base")} disabled={!typing || state.digits.length === 0} onClick={() => onEvent({ type: "clear" })}>{t("board.pickup.clear")}</button>
        <button type="button" className={key} disabled={!typing} onClick={() => onEvent({ type: "digit", digit: "0" })}>0</button>
        <button type="button" className={cn(key, "text-xl")} disabled={!typing || state.digits.length === 0} aria-label={t("board.pickup.backspace")} onClick={() => onEvent({ type: "back" })}>
          <span aria-hidden>⌫</span>
        </button>
      </div>
      {state.phase === "locked" ? (
        <Button size="lg" disabled={!lockExpired(state, nowMs)} onClick={() => onEvent({ type: "unlock" })}>{t("board.pickup.unlock")}</Button>
      ) : state.phase !== "verified" ? (
        <Button variant="primary" size="lg" busy={state.phase === "checking"} disabled={state.digits.length !== CODE_LENGTH} onClick={() => onEvent({ type: "submit" })}>
          {t("board.pickup.submit")}
        </Button>
      ) : null}
    </div>
  );
}
