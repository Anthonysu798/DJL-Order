// One category: its name, its name in other languages, and when it is served (08 §6). Saves to the draft.
"use client";
import type { DraftOperation, MenuCategoryWire } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AddIcon, Banner, Button, Field } from "@maple/ui";
import { useRef, useState } from "react";
import { categoryOperation, formFromCategory, MAX_TIMES, newTime, type CategoryForm, type CategoryProblem } from "./categoryForm.ts";
import { ServiceTimeRow } from "./ServiceTimeRow.tsx";
import { TranslationFields } from "./TranslationFields.tsx";

interface Props {
  readonly category: MenuCategoryWire;
  readonly pending: boolean;
  readonly onSave: (ops: DraftOperation[]) => Promise<boolean>;
  readonly onDone: () => void;
}

export function CategoryEditor({ category, pending, onSave, onDone }: Props) {
  const t = useT();
  const [form, setForm] = useState<CategoryForm>(() => formFromCategory(category));
  const [problem, setProblem] = useState<CategoryProblem | null>(null);
  const nextId = useRef(form.times.length);
  const set = (patch: Partial<CategoryForm>) => setForm((f) => ({ ...f, ...patch }));
  const submit = async () => {
    const r = categoryOperation(form, category);
    if ("problem" in r) return setProblem(r.problem);
    setProblem(null);
    if (await onSave([r.op])) onDone();
  };
  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {problem ? <Banner tone="danger">{t(`menu.categories.problem.${problem}`)}</Banner> : null}
      <Field label={t("menu.categories.name")} required maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <TranslationFields names={form.names} onChange={(names) => set({ names })} />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium text-ink">{t("menu.categories.served")}</legend>
        {[false, true].map((limited) => (
          <label key={String(limited)} className="flex min-h-11 items-center gap-3 text-[15px] text-ink">
            <input type="radio" name="served" checked={form.limited === limited} onChange={() => set({ limited })} className="size-5 accent-ink" />
            {t(limited ? "menu.categories.servedAt" : "menu.categories.servedAlways")}
          </label>
        ))}
      </fieldset>
      {form.limited ? (
        <div className="flex flex-col gap-3">
          {form.times.map((row, i) => (
            <ServiceTimeRow key={row.id} row={row} number={i + 1} onChange={(next) => set({ times: form.times.map((x) => (x.id === row.id ? next : x)) })}
              onRemove={form.times.length > 1 ? () => set({ times: form.times.filter((x) => x.id !== row.id) }) : undefined} />
          ))}
          <Button size="sm" variant="ghost" flush="start" icon={AddIcon} className="self-start" disabled={form.times.length >= MAX_TIMES}
            onClick={() => { nextId.current += 1; set({ times: [...form.times, newTime(`n${nextId.current}`)] }); }}>{t("menu.categories.addTime")}</Button>
          <p className="text-sm text-ink-subtle">{t("menu.categories.servedHint")}</p>
        </div>
      ) : null}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onDone}>{t("common.actions.cancel")}</Button>
        <Button type="submit" variant="primary" busy={pending}>{t("menu.categories.save")}</Button>
      </div>
    </form>
  );
}
