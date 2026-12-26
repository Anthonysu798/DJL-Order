// Offers by email (off unless chosen, CASL), a copy of the data, and the request to delete the account (PRIV-004/005),
// drawn as the settings pages draw things: a white card of rows. Both the copy and the deletion need a sign-in from the
// last 10 minutes; when the API says so (STEP_UP_REQUIRED) the person is asked to sign in again, nothing is retried.
"use client";
import type { AccountView } from "@maple/contracts";
import { FALLBACK_TIME_ZONE, formatDay, useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, Delete02Icon, Download04Icon, Icon, Mail01Icon, Tick02Icon } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { ApiFailure, saveJson } from "../api/index.ts";
import { KitDialog, KitSwitch } from "../shop-kit/index.ts";
import { accountApi } from "./accountApi.ts";
import "./styles/profile.css";

export function OffersPanel({ on }: { readonly on: boolean }) {
  const t = useT();
  const locale = useLocale();
  const name = useId();
  const [value, setValue] = useState(on);
  const [note, setNote] = useState<"saved" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const set = async (email: boolean) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    setValue(email);
    try {
      await accountApi.setOffers({ email, locale });
      setNote("saved");
    } catch {
      setValue(!email); // what the server still has
      setNote("failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h3 className="wb-ch2">{t("account.offers.title")}</h3>
      <div className="wb-card">
        <div className="wb-row">
          <span className="wb-ic" aria-hidden="true"><Icon icon={Mail01Icon} className="i" /></span>
          <div className="wb-tx"><b id={name}>{t("account.offers.label")}</b><span>{t("account.offers.hint")}</span></div>
          <KitSwitch checked={value} onChange={(next) => void set(next)} labelledBy={name} aria-disabled={busy} />
        </div>
      </div>
      <div className="wb-st" role="status">
        {note ? <p className={note === "saved" ? "ok" : "no"}><Icon icon={note === "saved" ? Tick02Icon : AlertCircleIcon} className="i s" />{t(note === "saved" ? "account.offers.saved" : "account.addresses.failed")}</p> : null}
      </div>
    </>
  );
}

export type DataProblem = "again" | "failed";
/** Only "sign in again" has an answer of its own; anything else is "that didn't work". */
export const dataProblemOf = (e: unknown): DataProblem => (e instanceof ApiFailure && e.code === "STEP_UP_REQUIRED" ? "again" : "failed");

function DataProblemNote({ problem, onAgain }: { readonly problem: DataProblem; readonly onAgain: () => void }) {
  const t = useT();
  return (
    <div className="alert pf-alert" role="alert">
      <Icon icon={AlertCircleIcon} className="i" />
      <span>{problem === "failed" ? t("account.addresses.failed") : t("account.privacy.again")}</span>
      {problem === "again" ? <button type="button" className="btn w press wb-sm" onClick={onAgain}>{t("account.privacy.againAction")}</button> : null}
    </div>
  );
}

export function DataPanel({ deletion: first }: { readonly deletion: AccountView["deletion"] }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [deletion, setDeletion] = useState(first);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"copy" | "delete" | null>(null);
  const [problem, setProblem] = useState<DataProblem | null>(null);
  const run = async (what: "copy" | "delete", work: () => Promise<void>) => {
    if (busy) return;
    setBusy(what);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(dataProblemOf(e));
    } finally {
      setAsking(false);
      setBusy(null);
    }
  };
  const again = async () => { await accountApi.signOut().catch(() => undefined); router.refresh(); };
  const copying = busy === "copy";
  const deleting = busy === "delete";
  return (
    <>
      <h3 className="wb-ch2">{t("account.privacy.title")}</h3>
      <p className="wb-cl">{t("profile.data.lead")}</p>
      {problem ? <DataProblemNote problem={problem} onAgain={() => void again()} /> : null}
      <div className="wb-card">
        <div className="wb-row">
          <span className="wb-ic" aria-hidden="true"><Icon icon={Download04Icon} className="i" /></span>
          <div className="wb-tx"><b>{t("profile.data.copyTitle")}</b><span>{t("account.privacy.copyHint")}</span></div>
          <div className="wb-acts">
            <button type="button" className="btn w d press wb-sm" aria-disabled={copying} aria-busy={copying} onClick={() => void run("copy", async () => saveJson(await accountApi.copy(), "maple-account.json"))}>
              {copying ? <span className="wb-spin" aria-hidden="true" /> : null}{t("account.privacy.copy")}
            </button>
          </div>
        </div>
        <div className="wb-row">
          <span className="wb-ic" aria-hidden="true"><Icon icon={Delete02Icon} className="i" /></span>
          {deletion ? (
            <div className="wb-tx" role="status"><b>{t("profile.data.requestedTitle")}</b><span>{t("account.privacy.requested", { date: formatDay(deletion.due_at, locale, FALLBACK_TIME_ZONE) })}</span></div>
          ) : (
            <>
              <div className="wb-tx"><b>{t("profile.data.deleteTitle")}</b><span>{t("profile.data.deleteHint")}</span></div>
              <div className="wb-acts"><button type="button" className="btn wb-ghost press wb-sm wb-red" onClick={() => setAsking(true)}>{t("account.privacy.delete")}</button></div>
            </>
          )}
        </div>
      </div>
      <KitDialog confirm open={asking} onOpenChange={setAsking} title={t("account.privacy.deleteTitle")} description={t("account.privacy.deleteBody")} closeLabel={t("common.actions.close")} busy={deleting}
        footer={<>
          <button type="button" className="btn plate press" aria-disabled={deleting} onClick={() => { if (!deleting) setAsking(false); }}>{t("account.privacy.keep")}</button>
          <button type="button" className="btn wb-danger press" aria-disabled={deleting} aria-busy={deleting} onClick={() => void run("delete", async () => setDeletion(await accountApi.requestDeletion()))}>
            {deleting ? <span className="wb-spin" aria-hidden="true" /> : null}{t("account.privacy.deleteConfirm")}
          </button>
        </>} />
    </>
  );
}
