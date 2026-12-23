// Store switcher: a native select (best keyboard/screen-reader/phone behaviour), styled to the kit.
"use client";
import { useT } from "@maple/i18n";
import { ChevronDownIcon, Icon, StoreIcon } from "@maple/ui";
import { useStore } from "./StoreContext.tsx";

export function StoreScope() {
  const t = useT();
  const { stores, store, selectStore } = useStore();
  return (
    <label className="relative inline-flex min-h-11 min-w-0 items-center gap-2 rounded-sm whitespace-nowrap -ml-3 pr-8 pl-3 text-[15px] text-ink transition-colors hover:bg-sunken">
      <Icon icon={StoreIcon} size={17} className="text-ink-subtle" />
      <span className="sr-only">{t("shell.store.switcher")}</span>
      <select value={store.id} onChange={(e) => selectStore(e.target.value)}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0" aria-label={t("shell.store.switcher")}>
        {stores.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.city}</option>)}
      </select>
      <span className="min-w-0 max-w-[11ch] truncate font-medium sm:max-w-[24ch]">{store.name}</span>
      <span className="hidden text-ink-subtle xl:inline">· {store.city}</span>
      <Icon icon={ChevronDownIcon} size={15} className="pointer-events-none absolute right-2.5 text-ink-subtle" />
    </label>
  );
}
