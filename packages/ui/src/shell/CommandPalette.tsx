// ⌘K / Ctrl+K: jump to a page or an order code, run a store action. Listbox pattern with aria-activedescendant.
"use client";
import { useT } from "@maple/i18n";
import { Dialog } from "radix-ui";
import { useEffect, useId, useMemo, useState } from "react";
import { Icon, SearchIcon, type IconGlyph } from "../icons/index.ts";
import { cx } from "../primitives/index.ts";

export interface Command {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly icon?: IconGlyph;
  readonly keywords?: string;
  readonly run: () => void;
}

export function CommandPalette({ commands, open, onOpenChange }: { readonly commands: readonly Command[]; readonly open: boolean; readonly onOpenChange: (o: boolean) => void }) {
  const t = useT();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); onOpenChange(!open); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? commands.filter((c) => `${c.label} ${c.keywords ?? ""}`.toLowerCase().includes(q)) : commands;
  }, [commands, query]);

  const choose = (c: Command | undefined) => { if (!c) return; onOpenChange(false); setQuery(""); c.run(); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(results.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(results[active]); }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setQuery(""); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgb(11_12_15/0.5)] backdrop-blur-[3px] data-[state=open]:animate-[m-fade_200ms_linear]" />
        <Dialog.Content aria-describedby={undefined} className="fixed top-[12vh] left-1/2 z-50 w-[calc(100%-24px)] max-w-[600px] -translate-x-1/2 overflow-hidden rounded-lg border border-line bg-surface shadow-pop data-[state=open]:animate-[m-pop_320ms_var(--ease-spring)]">
          <Dialog.Title className="sr-only">{t("shell.command.open")}</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-line px-5">
            <Icon icon={SearchIcon} className="text-ink-subtle" />
            <input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKeyDown}
              role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
              aria-label={t("shell.command.placeholder")} placeholder={t("shell.command.placeholder")}
              className="min-h-16 flex-1 bg-transparent text-lg text-ink outline-none placeholder:text-ink-subtle" />
          </div>
          <ul id={listId} role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
            {results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-ink-subtle">{t("shell.command.empty")}</li> : null}
            {results.map((c, i) => (
              <li key={c.id} id={`${listId}-${c.id}`} role="option" aria-selected={i === active}
                onPointerMove={() => setActive(i)} onClick={() => choose(c)}
                className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-[16px] px-4 text-[15px] transition-colors duration-100", i === active ? "bg-ink text-bg" : "text-ink-muted")}>
                {c.icon ? <Icon icon={c.icon} size={17} /> : null}
                <span className="flex-1 truncate">{c.label}</span>
                <span className="text-[13px] opacity-80">{c.group}</span>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
