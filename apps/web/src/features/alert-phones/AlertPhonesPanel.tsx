// Settings → Text alerts (08 §6, MRC-009): up to three numbers that are texted when orders wait or the store pauses.
"use client";
import type { AlertPhones } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, Panel, Skeleton } from "@maple/ui";
import { useCallback, useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";
import { AddAlertPhone } from "./AddAlertPhone.tsx";

const MAX = 3;
type State = { readonly kind: "loading" | "error" } | { readonly kind: "ready"; readonly phones: AlertPhones["phones"] };

export function AlertPhonesPanel({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const base = `/v1/merchant/stores/${storeId}/alert-phones` as const;
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const load = useCallback(async () => {
    try { setState({ kind: "ready", phones: (await apiCall<AlertPhones>("GET", base)).phones }); } catch { setState({ kind: "error" }); }
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  const remove = async (id: string, last4: string) => {
    setBusy(id);
    setNotice(null);
    try {
      setState({ kind: "ready", phones: (await apiCall<AlertPhones>("DELETE", `${base}/${id}`)).phones });
      setNotice({ tone: "info", text: t("settings.alerts.removed", { last4 }) });
    } catch {
      setNotice({ tone: "danger", text: t("shell.errors.actionFailed") });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Panel title={t("settings.alerts.title")} description={t("settings.alerts.body")}>
      <div className="flex flex-col gap-4">
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        {state.kind === "loading" ? <Skeleton className="h-14 w-full" /> : null}
        {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={() => void load()}>{t("common.actions.retry")}</Button>}>{t("settings.alerts.loadFailed")}</Banner> : null}
        {state.kind === "ready" && state.phones.length === 0 ? <p className="text-[15px] text-ink-muted">{t("settings.alerts.none")}</p> : null}
        {state.kind === "ready" && state.phones.length > 0 ? (
          <ul className="divide-y divide-line border-y border-line">
            {state.phones.map((p) => (
              <li key={p.id} className="flex min-h-14 items-center justify-between gap-4">
                <span className="m-tnum text-[15px] text-ink">{t("driver.list.phone", { last4: p.last4 })}</span>
                <Button size="sm" variant="ghost" flush="end" busy={busy === p.id} aria-label={t("settings.alerts.removeOne", { last4: p.last4 })}
                  onClick={() => void remove(p.id, p.last4)}>{t("settings.alerts.remove")}</Button>
              </li>
            ))}
          </ul>
        ) : null}
        {state.kind === "ready" && state.phones.length < MAX ? (
          <AddAlertPhone base={base} onAdded={(phones, last4) => { setState({ kind: "ready", phones }); setNotice({ tone: "info", text: t("settings.alerts.added", { last4 }) }); }} />
        ) : null}
      </div>
    </Panel>
  );
}
