// The side list: the name, the pages in groups, and at the foot who is signed in and the way out. The same part fills
// the fixed column on a wide screen and the drawer on a narrow one.
"use client";
import { useT } from "@maple/i18n";
import { AccountIcon, Brand, Icon, SignOutIcon, StatusDot } from "@maple/ui";
import Link from "next/link";
import { isCurrent, type NavGroup, type Role } from "./navigation.ts";
import { useSignOut } from "./useSignOut.ts";

export interface ConsoleSidebarProps {
  readonly groups: readonly NavGroup[];
  readonly current: string;
  readonly role: Role;
  readonly badges: Readonly<Record<string, number>>;
  readonly build: string | null;
}

export function ConsoleSidebar({ groups, current, role, badges, build }: ConsoleSidebarProps) {
  const t = useT();
  const { signOut, leaving } = useSignOut();
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <Link href="/admin" className="rounded-sm"><Brand /></Link>
        <span className="rounded-[6px] border border-line px-1.5 py-0.5 text-xs leading-none text-ink-subtle">{t("staffConsole.product")}</span>
      </div>
      <nav aria-label={t("shell.nav.label")} className="min-h-0 flex-1 overflow-y-auto px-3 pt-4 pb-6">
        {groups.map((group) => (
          <div key={group.id} className="mt-6 first:mt-0">
            <p id={`nav-${group.id}`} className="px-2 pb-2 text-xs text-ink-subtle">{t(`staffConsole.group.${group.id}`)}</p>
            <ul aria-labelledby={`nav-${group.id}`} className="flex flex-col gap-0.5">
              {group.entries.map((entry) => {
                const on = isCurrent(current, entry.href);
                const count = badges[entry.href] ?? 0;
                return (
                  <li key={entry.href}>
                    <Link href={entry.href} aria-current={on ? "page" : undefined} className="m-console-row focus-visible:-outline-offset-1">
                      <Icon icon={entry.icon} size={18} className={on ? "shrink-0 text-ink" : "shrink-0 text-ink-subtle"} />
                      <span className="min-w-0 flex-1 truncate">{t(entry.key)}</span>
                      {count > 0 ? <span aria-hidden className="m-tnum grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-ink px-1.5 text-[11px] leading-none font-medium text-bg">{count}</span>
                        : entry.href === "/admin/live" ? <StatusDot tone="success" /> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-line p-3">
        <div className="flex items-center gap-2.5 px-2 pb-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-ink-muted"><Icon icon={AccountIcon} size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-ink">{t(`admin.role.${role}`)}</span>
            {build ? <span className="m-code block truncate text-[11px] text-ink-subtle">{t("staffConsole.build", { version: build })}</span> : null}
          </span>
        </div>
        <button type="button" onClick={signOut} disabled={leaving} aria-busy={leaving || undefined} className="m-console-row w-full text-left disabled:opacity-50">
          <Icon icon={SignOutIcon} size={18} className="shrink-0 text-ink-subtle" />
          {t("shell.account.signOut")}
        </button>
      </div>
    </div>
  );
}
