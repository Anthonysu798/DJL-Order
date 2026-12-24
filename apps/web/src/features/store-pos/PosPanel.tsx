// Settings → Your POS (specs/02 §10.3, §10.5): connect Square or Deliverect, choose the location, answer the taxes, watch the menu, go back to the tablet.
"use client";
import type { PosLinkView } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, Panel, Sheet, Skeleton } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";
import { ConnectChoices } from "./ConnectChoices.tsx";
import { LinkStatus } from "./LinkStatus.tsx";
import { LocationPicker } from "./LocationPicker.tsx";
import { posApi } from "./posApi.ts";

const POLL_MS = 4_000;
/** While somebody is working in Deliverect, in another window. */
const POLL_ELSEWHERE_MS = 15_000;

interface Props { readonly storeId: string; readonly timeZone: string; readonly isOwner: boolean }

export function PosPanel(props: Props) {
  const t = useT();
  const { storeId, isOwner } = props;
  const [state, setState] = useState<PosLinkView | "loading" | "error">("loading");
  const [signIn, setSignIn] = useState(false);
  const load = useCallback((quiet = false) => posApi.view(storeId).then(setState, () => { if (!quiet) setState("error"); }), [storeId]);
  useEffect(() => { void load(); }, [load]);
  const link = typeof state === "string" ? null : state.link;
  // Reading a menu and disconnecting finish by themselves within a minute, and Deliverect tells us what was done there; the page follows.
  const moving = link !== null && (link.status === "ENDING" || (link.status === "ACTIVE" && link.menu === "READING"));
  const elsewhere = typeof state !== "string" && ((link === null && state.code_until !== null) || link?.status === "WAITING" || (link?.status === "ENDED" && state.code_until !== null) || (link?.status === "ACTIVE" && link.menu === "NOT_SENT"));
  const every = moving ? POLL_MS : elsewhere ? POLL_ELSEWHERE_MS : null;
  useEffect(() => {
    if (every === null) return;
    const timer = setInterval(() => { void load(true); }, every);
    return () => clearInterval(timer);
  }, [every, load]);

  const askSignIn = () => setSignIn(true);
  const body = () => {
    if (state === "loading") return <Skeleton className="h-24 w-full" />;
    if (state === "error") return <Banner tone="danger" action={<Button size="sm" onClick={() => { setState("loading"); void load(); }}>{t("common.actions.retry")}</Button>}>{t("pos.loadFailed")}</Banner>;
    if (!state.link) {
      if (state.can_connect.length === 0) return <p className="text-[15px] text-ink-muted">{t("pos.notAvailable")}</p>;
      return isOwner ? <ConnectChoices storeId={storeId} timeZone={props.timeZone} view={state} onSignIn={askSignIn} onCode={() => void load(true)} /> : <p className="text-[15px] text-ink-muted">{t("pos.ownerOnly")}</p>;
    }
    if (state.link.status === "CHOOSE_LOCATION") {
      return isOwner ? <LocationPicker storeId={storeId} onView={setState} onSignIn={askSignIn} /> : <p className="text-[15px] text-ink-muted">{t("pos.ownerOnly")}</p>;
    }
    return <LinkStatus {...props} link={state.link} codeUntil={state.code_until} onCode={() => void load(true)} onView={setState} onSignIn={askSignIn} />;
  };
  return (
    <Panel title={t("pos.title")} description={t("pos.body")}>
      {body()}
      {signIn ? <SignInAgain onClose={() => setSignIn(false)} /> : null}
    </Panel>
  );
}

function SignInAgain({ onClose }: { readonly onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const go = async () => { await apiCall("POST", "/v1/auth/sign-out").catch(() => undefined); router.replace("/sign-in?next=/m/settings"); };
  return (
    <Sheet open side="center" onOpenChange={(o) => { if (!o) onClose(); }} title={t("pos.again.action")} description={t("pos.again.body")} closeLabel={t("common.actions.close")}
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.actions.cancel")}</Button><Button variant="primary" onClick={() => void go()}>{t("pos.again.action")}</Button></>}>{null}</Sheet>
  );
}
