// "That didn't work": a page that failed to render. Never shows the error's message, which can carry server detail
// (AGENTS §5); the digest is enough for support to find it in the logs. The words are the shared ones every area of the
// site loads, because the app's error file shows this for the restaurant dashboard and the staff console too.
"use client";
import { useT } from "@maple/i18n";
import { Alert02Icon } from "@maple/ui";
import { beat, StateFrame, StateIcon, StateLink, StateRef } from "./StateFrame.tsx";

export interface SomethingWrongViewProps {
  /** `error.digest`: the id of the failure in the server's logs. */
  readonly digest?: string;
  /** What "Try again" does. Left out: the page is loaded again. */
  readonly onRetry?: () => void;
  /** True outside the customer frame. */
  readonly standalone?: boolean;
}

export function SomethingWrongView({ digest, onRetry, standalone = false }: SomethingWrongViewProps) {
  const t = useT();
  const retry = onRetry ?? (() => window.location.reload());
  return (
    <StateFrame photo="ramen" standalone={standalone} alert>
      <StateIcon icon={Alert02Icon} />
      <h1 className="ss-h rise">{t("common.states.errorTitle")}</h1>
      <p className="ss-lead rise" style={beat(1)}>{t("common.states.errorBody")}</p>
      <button type="button" className="btn k d lg press wb-wide ss-go rise" style={beat(2)} onClick={retry}>{t("common.actions.retry")}</button>
      <p className="ss-2 rise" style={beat(3)}><StateLink plain={standalone} href="/" className="wb-lk">{t("common.notFound.home")}</StateLink></p>
      {digest ? <StateRef code={digest} order={4} /> : null}
    </StateFrame>
  );
}
