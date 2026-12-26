// Item form (08 §6 right pane). Saves to the DRAFT only; customers see changes after Publish.
"use client";
import { DIETARY_TAG_VALUES, ITEM_TAX_CATEGORY_VALUES, type DraftOperation, type MenuWire, type MenuItemWire } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Button, Field } from "@maple/ui";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { AllergenField } from "./AllergenField.tsx";
import { GroupPicker } from "./GroupPicker.tsx";
import { namesToSend } from "./nameTranslations.ts";
import { PhotoField } from "./PhotoField.tsx";
import { TranslationFields } from "./TranslationFields.tsx";
import { centsToInput, parsePriceToCents } from "../price-input/index.ts";

export type EditorTarget = { readonly kind: "existing"; readonly item: MenuItemWire } | { readonly kind: "new"; readonly categoryKey: string };
type Form = Omit<MenuItemWire, "stable_key" | "sort">;

const selectCls = "min-h-12 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong";

function initialForm(target: EditorTarget): Form {
  if (target.kind === "existing") {
    const i = target.item;
    return {
      category_key: i.category_key, name: i.name, name_i18n: i.name_i18n ?? {}, description: i.description, price_cents: i.price_cents, tax_category: i.tax_category,
      image_url: i.image_url, dietary_tags: i.dietary_tags, allergens: i.allergens, spice_level: i.spice_level,
      max_qty_per_order: i.max_qty_per_order, group_keys: i.group_keys,
    };
  }
  return {
    category_key: target.categoryKey, name: "", description: null, price_cents: null, tax_category: "PREPARED_FOOD", image_url: null,
    dietary_tags: [], allergens: null, spice_level: null, max_qty_per_order: 20, group_keys: [],
  };
}

function DescriptionField({ value, onChange }: { readonly value: string | null; readonly onChange: (value: string | null) => void }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="item-description" className="text-sm font-medium text-ink">{t("menu.editor.description")}</label>
      <textarea id="item-description" rows={3} maxLength={600} value={value ?? ""} aria-describedby="item-description-hint"
        onChange={(e) => onChange(e.target.value || null)}
        className="rounded-sm border border-field bg-surface px-3 py-2 text-[15px] text-ink hover:border-line-strong" />
      <p id="item-description-hint" className="text-sm text-ink-subtle">{t("menu.editor.descriptionHint")}</p>
    </div>
  );
}

interface Props {
  readonly target: EditorTarget;
  readonly menu: MenuWire;
  readonly pending: boolean;
  readonly onSave: (ops: DraftOperation[]) => Promise<boolean>;
  /** Sends a dish photo and answers with its address (CAT-016). */
  readonly onUpload: (file: File) => Promise<string>;
  readonly photoSrc: (url: string) => string;
  readonly onClose: () => void;
  /** Places the fields and the buttons. The buttons go outside the scrolling part: laid over it, "Remove from menu" covers the fields below. */
  readonly frame: (fields: ReactNode, actions: ReactNode) => ReactNode;
}

export function ItemEditor({ target, menu, pending, onSave, onUpload, photoSrc, onClose, frame }: Props) {
  const t = useT();
  const locale = useLocale();
  const formId = useId();
  const [form, setForm] = useState<Form>(() => initialForm(target));
  const [price, setPrice] = useState(() => centsToInput(form.price_cents, locale));
  const [priceError, setPriceError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parsePriceToCents(price);
    if (cents === null) return setPriceError(t("menu.errors.invalidPrice"));
    setPriceError(null);
    const keyPart = target.kind === "existing" ? { stable_key: target.item.stable_key } : { temp_key: "tmp:new-item" };
    const ok = await onSave([{ op: "upsert_item", item: { ...form, name_i18n: namesToSend(form.name_i18n ?? {}), price_cents: cents, ...keyPart } }]);
    if (ok && target.kind === "new") onClose();
  }

  const toggleDiet = (d: (typeof DIETARY_TAG_VALUES)[number]) =>
    set("dietary_tags", form.dietary_tags.includes(d) ? form.dietary_tags.filter((x) => x !== d) : [...form.dietary_tags, d]);

  const actions = (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      {target.kind === "existing" ? (
        <Button variant="danger" disabled={pending}
          onClick={() => void onSave([{ op: "archive_item", stable_key: target.item.stable_key }]).then((ok) => ok && onClose())}>
          {t("menu.actions.archive")}
        </Button>
      ) : <span />}
      <Button type="submit" form={formId} variant="primary" busy={pending} disabled={!form.name.trim() || sending}>{t("menu.actions.save")}</Button>
    </div>
  );

  return frame(
    <form id={formId} onSubmit={(e) => void submit(e)} className="flex flex-col gap-5" aria-label={form.name || t("menu.editor.newItem")}>
      <Field label={t("menu.editor.name")} required maxLength={120} value={form.name} onChange={(e) => set("name", e.target.value)} />
      <PhotoField value={form.image_url} name={form.name} src={photoSrc} onUpload={onUpload} onChange={(v) => set("image_url", v)} onBusy={setSending} />
      <TranslationFields names={form.name_i18n ?? {}} onChange={(v) => set("name_i18n", v)} />
      <DescriptionField value={form.description} onChange={(v) => set("description", v)} />
      <div className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-3">
        <Field label={t("menu.editor.price")} inputMode="decimal" value={price} error={priceError} onChange={(e) => setPrice(e.target.value)}
          inputClassName="m-tnum" />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="item-tax" className="text-sm font-medium text-ink">{t("menu.editor.tax")}</label>
          <select id="item-tax" className={selectCls} value={form.tax_category ?? ""} onChange={(e) => set("tax_category", e.target.value as Form["tax_category"])}>
            {ITEM_TAX_CATEGORY_VALUES.map((c) => <option key={c} value={c}>{t(`menu.taxCategory.${c}`)}</option>)}
          </select>
        </div>
      </div>
      <p className="-mt-3 text-sm text-ink-subtle">{t("menu.editor.priceHint")} {t("menu.taxHint")}</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="item-category" className="text-sm font-medium text-ink">{t("menu.editor.category")}</label>
          <select id="item-category" className={selectCls} value={form.category_key} onChange={(e) => set("category_key", e.target.value)}>
            {menu.categories.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
          </select>
        </div>
        <Field label={t("menu.editor.maxQty")} type="number" min={1} max={99} value={form.max_qty_per_order}
          onChange={(e) => set("max_qty_per_order", Math.min(99, Math.max(1, Number.parseInt(e.target.value || "1", 10))))} inputClassName="m-tnum" />
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium text-ink">{t("menu.editor.dietary")}</legend>
        <div className="grid grid-cols-2 gap-x-3">
          {DIETARY_TAG_VALUES.map((d) => (
            <label key={d} className="flex min-h-11 items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={form.dietary_tags.includes(d)} onChange={() => toggleDiet(d)} className="size-4 accent-[var(--m-accent)]" />
              {t(`menu.dietary.${d}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <AllergenField value={form.allergens} onChange={(v) => set("allergens", v)} />
      <GroupPicker menu={menu} keys={form.group_keys} onChange={(v) => set("group_keys", v)} />
    </form>,
    actions,
  );
}
