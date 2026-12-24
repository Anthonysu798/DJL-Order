// One option group: its name, how many a customer chooses, and the options in order (08 §6). Saves to the draft.
"use client";
import type { DraftOperation, MenuGroupWire } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { AddIcon, Banner, Button, CloseIcon, Field, Icon, SortableList } from "@maple/ui";
import { useRef, useState } from "react";
import { GroupTranslations } from "./GroupTranslations.tsx";
import { groupRule } from "./groupRule.ts";
import { OptionAllergens } from "./OptionAllergens.tsx";
import { emptyRow, formFromGroup, groupOperation, type GroupForm, type GroupProblem, type OptionRow } from "./optionGroupForm.ts";

interface Props {
  readonly group: MenuGroupWire | null;
  readonly pending: boolean;
  readonly onSave: (ops: DraftOperation[]) => Promise<boolean>;
  readonly onDone: () => void;
}

const MAX_OPTIONS = 50;
const GROUP = "group";
const input = "min-h-11 w-full rounded-sm border border-line bg-surface px-2.5 text-[15px] text-ink placeholder:text-ink-subtle hover:border-line-strong";
const whole = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.parseInt(v || String(lo), 10)));

export function OptionGroupEditor({ group, pending, onSave, onDone }: Props) {
  const t = useT();
  const locale = useLocale();
  const [form, setForm] = useState<GroupForm>(() => formFromGroup(group, locale));
  const [problem, setProblem] = useState<GroupProblem | null>(null);
  const nextId = useRef(form.options.length + 1);
  const set = (patch: Partial<GroupForm>) => setForm((f) => ({ ...f, ...patch }));
  const setRow = (id: string, patch: Partial<OptionRow>) => set({ options: form.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  const add = () => { const id = `new-${nextId.current += 1}`; set({ options: [...form.options, emptyRow(id)] }); };
  const reorder = (ids: string[]) => set({ options: ids.flatMap((id) => form.options.filter((o) => o.id === id)) });
  const submit = async () => {
    const r = groupOperation(form, group);
    if ("problem" in r) return setProblem(r.problem);
    setProblem(null);
    if (await onSave([r.op])) onDone();
  };

  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {problem ? <Banner tone="danger">{t(`menu.library.problem.${problem}`)}</Banner> : null}
      <Field label={t("menu.library.name")} hint={t("menu.library.nameHint")} required maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">{t("menu.library.rule")}</legend>
        <div className="grid grid-cols-3 items-end gap-3">
          <Field label={t("menu.library.min")} type="number" min={0} max={50} value={form.min} onChange={(e) => set({ min: whole(e.target.value, 0, 50) })} inputClassName="m-tnum" />
          <Field label={t("menu.library.max")} type="number" min={1} max={50} value={form.max} onChange={(e) => set({ max: whole(e.target.value, 1, 50) })} inputClassName="m-tnum" />
          <Field label={t("menu.library.perOption")} type="number" min={1} max={10} value={form.perOption} onChange={(e) => set({ perOption: whole(e.target.value, 1, 10) })} inputClassName="m-tnum" />
        </div>
        <p className="text-sm text-ink-muted" role="status">{groupRule(t, { min_select: form.min, max_select: form.max })}</p>
      </fieldset>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-ink">{t("menu.library.options")}</h3>
        <SortableList label={t("menu.library.options")} onOrder={reorder}
          entries={form.options.map((o, i) => ({ ...o, name: o.name || t("menu.library.optionNumber", { number: i + 1 }), typed: o.name }))}
          render={(o) => (
            <div className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_5.5rem_2.75rem]">
              <input className={`${input} max-sm:col-span-2`} aria-label={t("menu.library.optionName")} placeholder={t("menu.library.optionName")} maxLength={120} value={o.typed} onChange={(e) => setRow(o.id, { name: e.target.value })} />
              <input className={`${input} m-tnum`} aria-label={t("menu.library.extraFor", { name: o.name })} placeholder="+0.00" inputMode="decimal" value={o.price} onChange={(e) => setRow(o.id, { price: e.target.value })} />
              <button type="button" aria-label={t("menu.library.removeOption", { name: o.name })} onClick={() => set({ options: form.options.filter((x) => x.id !== o.id) })}
                className="m-press grid size-11 place-items-center rounded-full text-ink-muted hover:bg-sunken hover:text-danger"><Icon icon={CloseIcon} size={15} /></button>
              <div className="col-span-full"><OptionAllergens name={o.name} value={o.allergens} onChange={(allergens) => setRow(o.id, { allergens })} /></div>
            </div>
          )} />
        <p className="text-sm text-ink-subtle">{t("menu.library.extraHint")}</p>
        <Button size="sm" variant="ghost" flush="start" icon={AddIcon} className="self-start" disabled={form.options.length >= MAX_OPTIONS} onClick={add}>{t("menu.library.addOption")}</Button>
      </div>
      <GroupTranslations onChange={(id, names) => (id === GROUP ? set({ names }) : setRow(id, { names }))}
        entries={[{ id: GROUP, name: form.name || t("menu.library.name"), names: form.names }, ...form.options.map((o, i) => ({ id: o.id, name: o.name || t("menu.library.optionNumber", { number: i + 1 }), names: o.names }))]} />
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onDone}>{t("common.actions.back")}</Button>
        <Button type="submit" variant="primary" busy={pending}>{t("menu.library.save")}</Button>
      </div>
    </form>
  );
}
