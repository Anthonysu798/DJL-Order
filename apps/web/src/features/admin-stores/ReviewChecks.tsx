// The reviewer's own ticks (specs/09 §2 #4, #6, #8, #9). A price tick belongs to the menu it was made on.
"use client";
import type { AdminStoreDetail, ReviewCheckKey } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Panel } from "@maple/ui";
import { useAdminRole } from "../admin-shell/index.ts";

const KEYS = ["ADDRESS", "PRICES", "PHOTOS", "ZONES"] as const satisfies readonly ReviewCheckKey[];

export function ReviewChecks({ store, busy, onTick }: { readonly store: AdminStoreDetail; readonly busy: boolean; readonly onTick: (key: ReviewCheckKey, done: boolean) => void }) {
  const t = useT();
  const role = useAdminRole();
  const locked = busy || (role !== "OPS" && role !== "ADMIN");
  return (
    <Panel title={t("admin.stores.checksTitle")} description={t("admin.stores.checksHint")}>
      <ul className="-mx-2 flex flex-col">
        {KEYS.filter((k) => k !== "ADDRESS" || store.needs_address_check || store.checks.ADDRESS).map((k) => (
          <li key={k}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 text-[15px] text-ink hover:bg-sunken">
              <input type="checkbox" className="size-5 shrink-0 accent-(--m-ink)" checked={store.checks[k]} disabled={locked} onChange={(e) => onTick(k, e.target.checked)} />
              {t(`admin.stores.check.${k}`)}
            </label>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
