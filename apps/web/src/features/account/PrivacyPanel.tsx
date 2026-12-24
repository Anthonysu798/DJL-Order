// Offers by email (off unless chosen, CASL), a copy of the data, and the request to delete the account (PRIV-004/005).
"use client";
import type { AccountView } from "@maple/contracts";
import { FALLBACK_TIME_ZONE, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, ConfirmDialog, Notice, Section, SwitchRow } from "@maple/ui";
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
    <Section title={t("account.offers.title")}>
      <SwitchRow label={t("account.offers.label")} hint={t("account.offers.hint")} checked={value} disabled={busy} onChange={(on) => void set(on)} />
      <p role="status" className={note ? "mt-1 text-sm text-ink-muted" : "sr-only"}>{note === "saved" ? t("account.offers.saved") : note ? t("account.addresses.failed") : ""}</p>
    </Section>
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
    <Section title={t("account.privacy.title")}>
      <div className="flex flex-col gap-4">
        {problem ? (
          <Notice tone="warning" role="alert" action={problem === "again" ? <Button size="sm" shape="key" className="min-h-11" onClick={() => void again()}>{t("account.privacy.againAction")}</Button> : undefined}>
            {problem === "failed" ? t("account.addresses.failed") : t(`account.privacy.${problem}`)}
          </Notice>
        ) : null}
        <div>
          <Button shape="key" busy={busy === "copy"} onClick={() => void run("copy", async () => saveJson(await accountApi.copy(), "maple-account.json"))}>{t("account.privacy.copy")}</Button>
          <p className="mt-1.5 text-sm text-ink-subtle">{t("account.privacy.copyHint")}</p>
        </div>
        {deletion ? <p role="status" className="text-[15px] text-ink">{t("account.privacy.requested", { date: formatDay(deletion.due_at, locale, FALLBACK_TIME_ZONE) })}</p>
          : <Button variant="danger" shape="key" className="w-fit" onClick={() => setAsking(true)}>{t("account.privacy.delete")}</Button>}
      </div>
      <ConfirmDialog open={asking} onOpenChange={setAsking} title={t("account.privacy.deleteTitle")} body={t("account.privacy.deleteBody")} keepLabel={t("account.privacy.keep")}
        actionLabel={t("account.privacy.deleteConfirm")} busy={busy === "delete"} onAction={() => void run("delete", async () => setDeletion(await accountApi.requestDeletion()))} />
    </Section>
  );
}
