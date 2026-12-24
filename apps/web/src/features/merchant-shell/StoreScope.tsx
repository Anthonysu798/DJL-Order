// Store switcher: a real select laid over its own label; the list is styled in ui/styles/select.css.
"use client";
import { useT } from "@maple/i18n";
import { ChevronDownIcon, Icon, StoreIcon } from "@maple/ui";
import { useStore } from "./StoreContext.tsx";

export function StoreScope() {
  const t = useT();
  const { stores, store, selectStore } = useStore();
  return (
    <label className="relative inline-flex min-h-11 min-w-0 items-center gap-2 rounded-full whitespace-nowrap pr-9 pl-4 has-[select:focus-visible]:outline-1 has-[select:focus-visible]:outline-focus text-[15px] text-ink transition-colors hover:bg-sunken">
      <Icon icon={StoreIcon} size={17} className="text-ink-subtle" />
      <span className="sr-only">{t("shell.store.switcher")}</span>
      <select value={store.id} onChange={(e) => selectStore(e.target.value)}
        className="absolute inset-0 not-supports-[appearance:base-select]:appearance-none rounded-full text-transparent outline-none [&_option]:text-ink [&::picker-icon]:hidden" aria-label={t("shell.store.switcher")}>
        {stores.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.city}</option>)}
      </select>
      <span className="min-w-0 max-w-[11ch] truncate font-medium sm:max-w-[24ch]">{store.name}</span>
      <span className="hidden text-ink-subtle xl:inline">· {store.city}</span>
      <Icon icon={ChevronDownIcon} size={15} className="pointer-events-none absolute right-3.5 text-ink-subtle" />
    </label>
  );
}
