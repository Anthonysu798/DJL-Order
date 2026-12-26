// "Too many requests": the answer to a 429. When the caller knows how long to wait (`details.retry_after_s` on a
// RATE_LIMITED failure) the wait counts down and the button comes back at zero; when it does not, the button is there
// from the start and nothing pretends to know a time.
"use client";
import { formatElapsed, useT } from "@maple/i18n";
import { HourglassIcon } from "@maple/ui";
import { beat, StateFrame, StateIcon, StateLink, StateRef } from "./StateFrame.tsx";
import { useCountdown, waitSeconds } from "./useCountdown.ts";

export interface TooManyViewProps {
  /** Seconds until another try is allowed, as the API said. Left out: no countdown. */
  readonly retryAfterSeconds?: number;
  /** What "Try again" does. Left out: the page is loaded again. */
  readonly onRetry?: () => void;
  /** The failed request's id, for support (`ApiFailure.requestId`). */
  readonly reference?: string | null;
  /** True outside the customer frame. */
  readonly standalone?: boolean;
}

function Wait({ total, left }: { readonly total: number; readonly left: number }) {
  const t = useT();
  const waiting = left > 0;
  return (
    <div className="ss-wait rise" style={beat(2)} role="timer" aria-label={waiting ? t("gate.tooMany.waitLabel", { seconds: left }) : t("gate.tooMany.ready")}>
      <p><span>{t(waiting ? "gate.tooMany.wait" : "gate.tooMany.ready")}</span><b>{formatElapsed(left * 1000)}</b></p>
      <div className={waiting ? "ss-bar" : "ss-bar done"}><i style={{ transform: `scaleX(${(total - left) / total})` }} /></div>
    </div>
  );
}

export function TooManyView({ retryAfterSeconds, onRetry, reference, standalone = false }: TooManyViewProps) {
  const t = useT();
  const total = waitSeconds(retryAfterSeconds);
  const left = useCountdown(total);
  const waiting = left > 0;
  const retry = onRetry ?? (() => window.location.reload());
  return (
    <StateFrame photo="boba" standalone={standalone}>
      <StateIcon icon={HourglassIcon} />
      <h1 className="ss-h rise">{t("gate.tooMany.title")}</h1>
      <p className="ss-lead rise" style={beat(1)}>{t("gate.tooMany.lead")}</p>
      {total > 0 ? <Wait total={total} left={left} /> : null}
      <button type="button" className="btn k d lg press wb-wide ss-go rise" style={beat(3)} disabled={waiting} aria-disabled={waiting} onClick={retry}>
        {waiting ? t("gate.tooMany.retryIn", { time: formatElapsed(left * 1000) }) : t("gate.tooMany.retry")}
      </button>
      {/* A timer is not read out as it runs; this says once that the wait is over. */}
      <p className="cx-sr" role="status">{total > 0 && !waiting ? t("gate.tooMany.ready") : ""}</p>
      <p className="ss-2 rise" style={beat(4)}><StateLink plain={standalone} href="/" className="wb-lk">{t("gate.tooMany.home")}</StateLink></p>
      {reference ? <StateRef code={reference} order={5} /> : null}
    </StateFrame>
  );
}
