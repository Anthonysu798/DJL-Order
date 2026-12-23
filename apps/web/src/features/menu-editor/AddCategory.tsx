// Inline "new category" form under the category list. A new menu needs one before items can be added.
"use client";
import { useT } from "@maple/i18n";
import { Button } from "@maple/ui";
import { useState } from "react";

export function AddCategory({ onAdd, pending, prominent }: {
  readonly onAdd: (name: string) => Promise<boolean>;
  readonly pending: boolean;
  /** No categories yet: show the field straight away with a short explanation. */
  readonly prominent: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(prominent);
  const [name, setName] = useState("");
  if (!open) {
    return <Button variant="ghost" flush="start" size="sm" className="justify-start" onClick={() => setOpen(true)}>{t("menu.categories.add")}</Button>;
  }
  const submit = async () => {
    const clean = name.trim();
    if (!clean) return;
    if (await onAdd(clean)) { setName(""); setOpen(false); }
  };
  return (
    <form className="flex flex-col gap-2 rounded-sm bg-sunken p-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {prominent ? <p className="text-sm text-ink-muted">{t("menu.categories.firstHint")}</p> : null}
      <label htmlFor="new-category" className="text-sm font-medium text-ink">{t("menu.categories.name")}</label>
      <input id="new-category" value={name} maxLength={80} autoFocus={!prominent} onChange={(e) => setName(e.target.value)}
        className="min-h-11 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" />
      <div className="flex gap-2">
        <Button type="submit" variant="secondary" size="sm" busy={pending} disabled={!name.trim()}>{t("menu.categories.create")}</Button>
        {prominent ? null : <Button variant="ghost" size="sm" onClick={() => { setName(""); setOpen(false); }}>{t("common.actions.cancel")}</Button>}
      </div>
    </form>
  );
}
