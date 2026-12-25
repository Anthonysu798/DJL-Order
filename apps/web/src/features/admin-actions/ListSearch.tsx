// A list that can be long: a search field that narrows what is already on the page, and a quiet line saying how much of
// it is shown. Nothing is fetched; the server's order is kept.
"use client";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { Button, Icon, SearchIcon } from "@maple/ui";
import { useId, useState, type ReactNode } from "react";
import { ConsoleEmpty } from "../admin-shell/index.ts";

/** Lower case, no accents: "montreal" finds "Montréal". */
const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
/** Without spaces and dashes: "k7p2qx" finds the order code "K7P-2QX". */
const squash = (s: string) => s.replace(/[\s-]/g, "");

export interface ListSearchState<T> { readonly query: string; readonly setQuery: (q: string) => void; readonly shown: readonly T[]; readonly total: number }

/** `wordsOf` names what a row shows: its name, its order code. A row stays when any of them holds what was typed. */
export function useListSearch<T>(rows: readonly T[], wordsOf: (row: T) => readonly (string | null | undefined)[]): ListSearchState<T> {
  const [query, setQuery] = useState("");
  const needle = fold(query.trim());
  const tight = squash(needle);
  const has = (word: string | null | undefined) => { if (!word) return false; const w = fold(word); return w.includes(needle) || (tight.length > 0 && squash(w).includes(tight)); };
  return { query, setQuery, shown: needle ? rows.filter((r) => wordsOf(r).some(has)) : rows, total: rows.length };
}

export function ListSearch({ label, value, onChange }: { readonly label: string; readonly value: string; readonly onChange: (q: string) => void }) {
  const id = useId();
  return (
    <div className="relative w-[min(16rem,72vw)]">
      <label htmlFor={id} className="sr-only">{label}</label>
      <Icon icon={SearchIcon} size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle" />
      <input id={id} type="search" value={value} placeholder={label} autoComplete="off" spellCheck={false} maxLength={60} onChange={(e) => onChange(e.target.value)}
        className="min-h-9 w-full rounded-sm border border-field bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-subtle hover:border-line-strong pointer-coarse:min-h-11 pointer-coarse:text-base" />
    </div>
  );
}

/** Under the rows: "Showing 12 of 40". When the search leaves nothing, it says so and offers the whole list back. */
export function ListFoot<T>({ search, children }: { readonly search: ListSearchState<T>; readonly children: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  if (search.shown.length === 0 && search.total > 0) {
    return <ConsoleEmpty art="ticket" title={t("admin.list.noMatch")} body={t("admin.list.noMatchBody")} action={<Button size="sm" onClick={() => search.setQuery("")}>{t("admin.list.clear")}</Button>} />;
  }
  return (
    <>
      {children}
      <p role="status" className="m-tnum mt-1 border-t border-line pt-3 text-sm text-ink-subtle">{t("admin.list.shown", { shown: formatCount(search.shown.length, locale), total: formatCount(search.total, locale) })}</p>
    </>
  );
}
