// Offers by email (off unless chosen, CASL), a copy of the data, and the request to delete the account (PRIV-004/005).
"use client";
import type { AccountView } from "@maple/contracts";
import { FALLBACK_TIME_ZONE, formatDay, useLocale, useT } from "@maple/i18n";
import { Banner, Button, Panel, Sheet } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiFailure, saveJson } from "../api/index.ts";
import { accountApi } from "./accountApi.ts";

export function OffersPanel({ on }: { readonly on: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [value, setValue] = useState(on);
  const [note, setNote] = useState<"saved" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const set = async (email: boolean) => {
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
    <Panel title={t("account.offers.title")}>
      <label className="-my-1 flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ink">
        <input type="checkbox" checked={value} disabled={busy} aria-describedby="offers-hint" onChange={(e) => void set(e.target.checked)} className="size-[18px] shrink-0 accent-[var(--m-accent)]" />
        {t("account.offers.label")}
      </label>
      <p id="offers-hint" className="mt-1 text-sm text-ink-subtle">{t("account.offers.hint")}</p>
      <p role="status" className={note ? "mt-1 text-sm text-ink-muted" : "sr-only"}>{note === "saved" ? t("account.offers.saved") : note ? t("account.addresses.failed") : ""}</p>
    </Panel>
  );
}

type Problem = "again" | "failed";
const problemOf = (e: unknown): Problem => (e instanceof ApiFailure && e.code === "STEP_UP_REQUIRED" ? "again" : "failed");

export function DataPanel({ deletion: first }: { readonly deletion: AccountView["deletion"] }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [deletion, setDeletion] = useState(first);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"copy" | "delete" | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const run = async (what: "copy" | "delete", work: () => Promise<void>) => {
    setBusy(what);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(problemOf(e));
    } finally {
      setAsking(false);
      setBusy(null);
    }
  };
  const again = async () => { await accountApi.signOut().catch(() => undefined); router.refresh(); };
  return (
    <Panel title={t("account.privacy.title")}>
      <div className="flex flex-col gap-4">
        {problem ? (
          <div role="alert"><Banner tone="warning" action={problem === "again" ? <Button size="sm" className="min-h-11" onClick={() => void again()}>{t("account.privacy.againAction")}</Button> : undefined}>
            {problem === "failed" ? t("account.addresses.failed") : t(`account.privacy.${problem}`)}
          </Banner></div>
        ) : null}
        <div>
          <Button busy={busy === "copy"} onClick={() => void run("copy", async () => saveJson(await accountApi.copy(), "maple-account.json"))}>{t("account.privacy.copy")}</Button>
          <p className="mt-1.5 text-sm text-ink-subtle">{t("account.privacy.copyHint")}</p>
        </div>
        {deletion ? <p role="status" className="text-[15px] text-ink">{t("account.privacy.requested", { date: formatDay(deletion.due_at, locale, FALLBACK_TIME_ZONE) })}</p>
          : <Button variant="danger" className="w-fit" onClick={() => setAsking(true)}>{t("account.privacy.delete")}</Button>}
      </div>
      <Sheet open={asking} onOpenChange={(o) => { if (!busy) setAsking(o); }} side="center" tone="danger" title={t("account.privacy.deleteTitle")} closeLabel={t("common.actions.close")}
        footer={<>
          <Button disabled={busy !== null} onClick={() => setAsking(false)}>{t("account.privacy.keep")}</Button>
          <Button variant="danger" busy={busy === "delete"} onClick={() => void run("delete", async () => setDeletion(await accountApi.requestDeletion()))}>{t("account.privacy.deleteConfirm")}</Button>
        </>}>
        <p className="text-[15px] text-ink-muted">{t("account.privacy.deleteBody")}</p>
      </Sheet>
    </Panel>
  );
}
