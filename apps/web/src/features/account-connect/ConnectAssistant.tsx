// "Connect ChatGPT or Claude": what the assistant may do, which account it is, and one button. Nothing happens before the press.
"use client";
import type { ConnectResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { PlainNote, TitlePage } from "../plain-page/index.ts";

export interface ConnectAssistantProps { readonly attempt: string | null; readonly email: string }
/** An old sign-in is asked for again; an attempt that is over can only be started again in the assistant. */
export const problemOf = (e: unknown): "over" | "again" | "failed" =>
  !(e instanceof ApiFailure) ? "failed" : e.code === "STEP_UP_REQUIRED" ? "again" : e.details["reason"] === "EXPIRED" ? "over" : "failed";
const MAY = ["carts", "orders", "addresses"] as const;

export function ConnectAssistant({ attempt, email }: ConnectAssistantProps) {
  const t = useT();
  const [state, setState] = useState<"ready" | "busy" | "over" | "failed" | "again">(attempt ? "ready" : "over");
  const connect = async () => {
    setState("busy");
    try {
      const { redirect_url } = await apiCall<ConnectResult>("POST", "/v1/me/connect", { external_auth_id: attempt });
      window.location.assign(redirect_url);
    } catch (e) {
      setState(problemOf(e));
    }
  };
  // The sign-in page sends signed-in people straight on, so this session has to end first. Then back to this same attempt.
  const signInAgain = async () => {
    await apiCall("POST", "/v1/auth/sign-out").catch(() => undefined);
    window.location.assign(`/account/sign-in?next=${encodeURIComponent(`/account/connect?external_auth_id=${attempt}`)}`);
  };
  return (
    <TitlePage title={t("connect.title")} lead={t(state === "over" ? "connect.over" : state === "again" ? "connect.again" : "connect.lead")}
      note={state === "failed" ? <PlainNote tone="warning">{t("connect.failed")}</PlainNote> : null}>
      {state === "again" ? <p><button type="button" className="btn k lg press" onClick={() => void signInAgain()}>{t("connect.againAction")}</button></p> : null}
      {state === "over" || state === "again" ? null : (
        <div className="pp-doc">
          <section><p>{t("connect.as", { email })}</p></section>
          <section>
            <h2>{t("connect.may")}</h2>
            <ul>{MAY.map((m) => <li key={m}>{t(`connect.can.${m}`)}</li>)}</ul>
            <p>{t("connect.never")}</p>
          </section>
          <section>
            <p>{t("connect.stranger")}</p>
            <p style={{ marginTop: 20 }}><button type="button" className="btn k lg press" disabled={state === "busy"} aria-busy={state === "busy"} onClick={() => void connect()}>{t("connect.action")}</button></p>
          </section>
        </div>
      )}
    </TitlePage>
  );
}
