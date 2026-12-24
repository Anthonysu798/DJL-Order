// What each of the till's taxes means here (specs/02 §9). Nothing is chosen for the owner: a wrong guess is wrong tax.
"use client";
import { PosTaxCategory, type PosLinkView, type PosTaxesView } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, Skeleton, toast } from "@maple/ui";
import { useCallback, useEffect, useId, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { posApi } from "./posApi.ts";
import { usePosAction } from "./usePosAction.ts";

interface Props { readonly storeId: string; readonly pos: string; readonly onView: (v: PosLinkView) => void; readonly onSignIn: () => void }
type Category = PosTaxCategory | null;

export function TaxChoices({ storeId, pos, onView, onSignIn }: Props) {
  const t = useT();
  const [state, setState] = useState<PosTaxesView | "loading" | "error">("loading");
  const [changed, setChanged] = useState(false);
  const { busy, run } = usePosAction(onSignIn);
  const load = useCallback(() => posApi.taxes(storeId).then((v) => { setState(v); setChanged(false); }, () => setState("error")), [storeId]);
  useEffect(() => { void load(); }, [load]);
  if (state === "loading") return <Skeleton className="h-28 w-full" />;
  if (state === "error") return <Banner tone="danger" action={<Button size="sm" onClick={() => { setState("loading"); void load(); }}>{t("common.actions.retry")}</Button>}>{t("pos.taxes.failed", { pos })}</Banner>;
  const edit = (next: PosTaxesView) => { setState(next); setChanged(true); };
  const save = () => run(async () => {
    try {
      onView(await posApi.saveTaxes(storeId, { taxes: state.taxes.flatMap((x) => (x.category ? [{ tax_id: x.tax_id, category: x.category }] : [])), untaxed: state.untaxed }));
      setChanged(false);
      toast({ tone: "success", title: t("pos.taxes.saved") });
    } catch (e) {
      if (!(e instanceof ApiFailure) || e.code !== "REVISION_CONFLICT") throw e;
      await load();
      toast({ tone: "danger", title: t("pos.taxes.changed", { pos }) });
    }
  });
  return (
    <section aria-label={t("pos.taxes.title", { pos })} className="flex flex-col gap-3 border-t border-line pt-5">
      <h3 className="text-[15px] font-medium text-ink">{t("pos.taxes.title", { pos })}</h3>
      <p className="text-sm text-ink-subtle">{t("pos.taxes.body")} {t("menu.taxHint")}</p>
      <ul className="flex flex-col gap-3">
        {state.taxes.map((x) => (
          <Choice key={x.tax_id} label={x.percentage ? `${x.name} (${x.percentage}%)` : x.name} value={x.category} disabled={busy}
            onChange={(category) => edit({ ...state, taxes: state.taxes.map((y) => (y.tax_id === x.tax_id ? { ...y, category } : y)) })} />
        ))}
        <Choice label={t("pos.taxes.untaxed", { pos })} value={state.untaxed} disabled={busy} onChange={(untaxed) => edit({ ...state, untaxed })} />
      </ul>
      <div><Button busy={busy} disabled={!changed} onClick={() => void save()}>{t("pos.taxes.save")}</Button></div>
    </section>
  );
}

function Choice({ label, value, disabled, onChange }: { readonly label: string; readonly value: Category; readonly disabled: boolean; readonly onChange: (c: PosTaxCategory) => void }) {
  const t = useT();
  const id = useId();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
      <label htmlFor={id} className="min-w-0 flex-1 basis-48 text-[15px] break-words text-ink">{label}</label>
      <select id={id} value={value ?? ""} disabled={disabled} className="min-h-12 w-full rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong sm:w-60"
        onChange={(e) => { const hit = PosTaxCategory.options.find((o) => o === e.target.value); if (hit) onChange(hit); }}>
        <option value="" disabled>{t("pos.taxes.choose")}</option>
        {PosTaxCategory.options.map((c) => <option key={c} value={c}>{t(`menu.taxCategory.${c}`)}</option>)}
      </select>
    </li>
  );
}
