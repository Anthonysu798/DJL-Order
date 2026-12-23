// 86 an item on the LIVE menu (CAT-004): applies at once, independent of the draft. STAFF+ (08 §2).
"use client";
import type { AvailabilityEntry } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { cx } from "@maple/ui";
import { DropdownMenu } from "radix-ui";
import type { SoldOutUntil } from "./useMenuDraft.ts";

const item = "flex min-h-11 cursor-pointer items-center rounded-sm px-3 text-sm text-ink outline-none data-[highlighted]:bg-accent-wash";

interface Props {
  readonly name: string;
  readonly entry: AvailabilityEntry | undefined;
  readonly timeZone: string;
  readonly disabled: boolean;
  readonly onChange: (until: SoldOutUntil) => void;
}

export function SoldOutControl({ name, entry, timeZone, disabled, onChange }: Props) {
  const t = useT();
  const locale = useLocale();
  if (entry) {
    const label = entry.unavailable_until
      ? t("menu.items.soldOutUntil", { time: formatClock(new Date(entry.unavailable_until), locale, timeZone) })
      : t("menu.items.soldOutIndefinite");
    return (
      <button type="button" disabled={disabled} onClick={() => onChange(null)} title={label}
        aria-label={t("menu.soldOut.restoreFor", { name })}
        className="inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 rounded-sm bg-danger-wash px-2.5 text-[13px] font-medium text-danger transition-colors hover:border-signal disabled:opacity-55">
        <span aria-hidden className="size-2 rounded-full bg-danger" />{t("menu.actions.soldOut")}
      </button>
    );
  }
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger disabled={disabled} aria-label={t("menu.soldOut.menuFor", { name })}
        className={cx("inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 rounded-sm border border-line bg-surface px-2.5 text-[13px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink disabled:opacity-55")}>
        <span aria-hidden className="size-2 rounded-full bg-success" />{t("menu.actions.available")}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-56 rounded-md border border-line bg-raised p-1.5 shadow-pop">
          <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-xs text-ink-subtle">{t("menu.soldOut.menu")}</DropdownMenu.Label>
          <DropdownMenu.Item className={item} onSelect={() => onChange("END_OF_DAY")}>{t("menu.soldOut.today")}</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => onChange("INDEFINITE")}>{t("menu.soldOut.indefinite")}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
