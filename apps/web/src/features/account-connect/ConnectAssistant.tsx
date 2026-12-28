// "Connect ChatGPT or Claude": what the assistant may do, which account it is, and one button. Nothing happens before the press.
"use client";
import type { ConnectResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { PlainNote, TitlePage } from "../plain-page/index.ts";

export interface ConnectAssistantProps { readonly attempt: string | null; readonly email: string }
const MAY = ["carts", "orders", "addresses"] as const;

export function ConnectAssistant({ attempt, email }: ConnectAssistantProps) {
  const t = useT();
  const [state, setState] = useState<"ready" | "busy" | "over" | "failed">(attempt ? "ready" : "over");
  const connect = async () => {
    setState("busy");
    try {
      const { redirect_url } = await apiCall<ConnectResult>("POST", "/v1/me/connect", { external_auth_id: attempt });
      window.location.assign(redirect_url);
    } catch (e) {
      setState(e instanceof ApiFailure && e.details["reason"] === "EXPIRED" ? "over" : "failed");
    }
  };
  return (
    <TitlePage title={t("connect.title")} lead={t(state === "over" ? "connect.over" : "connect.lead")}
      note={state === "failed" ? <PlainNote tone="warning">{t("connect.failed")}</PlainNote> : null}>
      {state === "over" ? null : (
        <div className="pp-doc">
          <p>{t("connect.as", { email })}</p>
          <h2>{t("connect.may")}</h2>
          <ul>{MAY.map((m) => <li key={m}>{t(`connect.can.${m}`)}</li>)}</ul>
          <p>{t("connect.never")}</p>
          <p><button type="button" className="btn k lg press" disabled={state === "busy"} aria-busy={state === "busy"} onClick={() => void connect()}>{t("connect.action")}</button></p>
          <p>{t("connect.stranger")}</p>
        </div>
      )}
    </TitlePage>
  );
}
