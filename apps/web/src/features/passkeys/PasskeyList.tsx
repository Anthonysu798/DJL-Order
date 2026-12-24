// Your own passkeys: what each is called, when it was last used, add one, remove one. Used in the restaurant's settings
// and in the staff console; each brings its own addresses and its own way to confirm who you are.
"use client";
import type { PasskeyList as List, PasskeyRow } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { AddIcon, Banner, Button, Field, Sheet } from "@maple/ui";
import { useState, type ReactNode } from "react";
import { apiCall } from "../api/index.ts";
import { thisDevice } from "../store-devices/index.ts";
import { createPasskey, passkeyProblem, type PasskeyProblem } from "./passkeyApi.ts";

type Path = `/v1/${string}`;
export interface PasskeyPaths { readonly list: Path; readonly options: Path; readonly create: Path }
interface Props {
  readonly first: readonly PasskeyRow[];
  readonly paths: PasskeyPaths;
  readonly timeZone: string;
  /** Shown when the server wants a fresh proof first; `done` goes back to what the person was doing. */
  readonly confirm: (done: () => void) => ReactNode;
  readonly onChanged?: (count: number) => void;
}
type Ask = { readonly kind: "add" } | { readonly kind: "remove"; readonly row: PasskeyRow };

export function PasskeyList({ first, paths, timeZone, confirm, onChanged }: Props) {
  const t = useT();
  const locale = useLocale();
  const [rows, setRows] = useState(first);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PasskeyProblem | null>(null);
  const open = (next: Ask) => { setProblem(null); setLabel(thisDevice()); setAsk(next); };
  const day = (at: string) => formatDay(at, locale, timeZone);

  const send = async () => {
    if (!ask) return;
    setBusy(true);
    setProblem(null);
    try {
      if (ask.kind === "add") await createPasskey(paths, label.trim());
      const { passkeys } = ask.kind === "add" ? await apiCall<List>("GET", paths.list) : await apiCall<List>("DELETE", `${paths.list}/${ask.row.id}`);
      setRows(passkeys);
      onChanged?.(passkeys.length);
      setAsk(null);
    } catch (e) { setProblem(passkeyProblem(e)); }
    setBusy(false);
  };
  const title = ask?.kind === "remove" ? t("passkeys.removeTitle", { name: ask.row.label }) : t("passkeys.addTitle");

  return (
    <div className="flex flex-col gap-4">
      {rows.length === 0 ? <p className="text-[15px] text-ink-muted">{t("passkeys.none")}</p> : (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map((r) => (
            <li key={r.id} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] break-words text-ink">{r.label}</span>
                <span className="block text-sm text-ink-subtle">{r.last_used_at ? t("passkeys.used", { date: day(r.last_used_at) }) : t("passkeys.added", { date: day(r.created_at) })}</span>
              </span>
              <Button size="sm" variant="ghost" flush="end" aria-label={t("passkeys.removeOne", { name: r.label })} onClick={() => open({ kind: "remove", row: r })}>{t("passkeys.remove")}</Button>
            </li>
          ))}
        </ul>
      )}
      <Button size="sm" icon={AddIcon} className="self-start" onClick={() => open({ kind: "add" })}>{t("passkeys.add")}</Button>
      <Sheet busy={busy} open={ask !== null} side="center" tone={ask?.kind === "remove" ? "danger" : "plain"} onOpenChange={(o) => { if (!o) setAsk(null); }} title={title} closeLabel={t("common.actions.close")}
        footer={problem === "stepUp" ? undefined : <>
          <Button variant="ghost" disabled={busy} onClick={() => setAsk(null)}>{t("common.actions.cancel")}</Button>
          <Button variant={ask?.kind === "remove" ? "danger" : "primary"} busy={busy} disabled={ask?.kind === "add" && label.trim() === ""} onClick={() => void send()}>{t(ask?.kind === "remove" ? "passkeys.remove" : "passkeys.create")}</Button>
        </>}>
        {problem === "stepUp" ? confirm(() => setProblem(null)) : (
          <div className="flex flex-col gap-4">
            {problem ? <Banner tone={problem === "canceled" ? "info" : "danger"}>{t(`passkeys.problem.${problem}`)}</Banner> : null}
            <p className="text-[15px] text-ink-muted">{t(ask?.kind === "remove" ? "passkeys.removeBody" : "passkeys.addBody")}</p>
            {ask?.kind === "add" ? <Field label={t("passkeys.name")} hint={t("passkeys.nameHint")} maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} /> : null}
          </div>
        )}
      </Sheet>
    </div>
  );
}
