// Console frame (docs/DESIGN.md, "Staff console"): a fixed side list, a bar on top, the page under it. On a narrow screen
// the list is a drawer. The signed-in role travels to the pages; the API checks every action again.
"use client";
import { useT } from "@maple/i18n";
import { Banner, CloseIcon, CommandPalette, Icon, SignOutIcon, type Command } from "@maple/ui";
import { usePathname, useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useOnline } from "../merchant-shell/index.ts";
import { AccountMenu } from "./AccountMenu.tsx";
import { BuildNotice } from "./BuildNotice.tsx";
import { ConsoleSidebar } from "./ConsoleSidebar.tsx";
import { ConsoleTopBar } from "./ConsoleTopBar.tsx";
import { groupsFor, placeOf, type Role } from "./navigation.ts";
import { NoticeBell } from "./NoticeBell.tsx";
import { SessionNotice } from "./SessionNotice.tsx";
import type { Waiting } from "./notices.ts";
import { useSignOut } from "./useSignOut.ts";
import { useWaiting } from "./useWaiting.ts";

const RoleContext = createContext<Role>("SUPPORT");
/** What the person may do. The API checks every action again; this only hides buttons that would be refused. */
export const useAdminRole = () => useContext(RoleContext);

export interface AdminShellProps { readonly role: Role; readonly waiting: Waiting; readonly build: string | null; readonly children: ReactNode }

export function AdminShell({ role, waiting, build, children }: AdminShellProps) {
  const t = useT();
  const online = useOnline();
  const path = usePathname();
  const router = useRouter();
  const { signOut } = useSignOut();
  const { badges, notices } = useWaiting(waiting, role);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  useEffect(() => { setMenu(false); }, [path]);
  const groups = useMemo(() => groupsFor(role), [role]);
  const place = placeOf(path, groups);
  const commands = useMemo<readonly Command[]>(() => [
    ...groups.flatMap((g) => g.entries.map((e): Command => ({ id: e.href, label: t(e.key), group: t(`staffConsole.group.${g.id}`), icon: e.icon, run: () => router.push(e.href) }))),
    { id: "sign-out", label: t("shell.account.signOut"), group: t("staffConsole.group.account"), icon: SignOutIcon, run: signOut },
  // signOut is a new function on every render; the list only changes with the role or the language.
  ], [groups, t, router]);
  const side = <ConsoleSidebar groups={groups} current={path} role={role} badges={badges} build={build} />;
  return (
    <RoleContext.Provider value={role}>
      <div className="m-console flex min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-4 focus:py-2 focus:shadow-pop">{t("shell.skipToContent")}</a>
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-line bg-surface md:block">{side}</aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <ConsoleTopBar group={place ? t(`staffConsole.group.${place.group.id}`) : null} page={place ? t(place.entry.key) : null} onMenu={() => setMenu(true)} onSearch={() => setSearch(true)}>
            <NoticeBell notices={notices} />
            <AccountMenu role={role} />
          </ConsoleTopBar>
          {online ? null : <div className="px-4 pt-3 sm:px-6"><Banner tone="offline">{t("common.states.offline")}</Banner></div>}
          <SessionNotice />
          <BuildNotice build={build} />
          <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none sm:pl-3">{children}</main>
        </div>
      </div>
      <Dialog.Root open={menu} onOpenChange={setMenu}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgb(11_12_15/0.5)] data-[state=open]:animate-[m-fade_150ms_linear] md:hidden" />
          <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-[min(288px,86vw)] border-r border-line bg-surface shadow-pop outline-none data-[state=open]:animate-[m-fade_150ms_linear] md:hidden">
            <Dialog.Title className="sr-only">{t("staffConsole.menu.title")}</Dialog.Title>
            <Dialog.Close aria-label={t("staffConsole.menu.close")} className="absolute top-1.5 right-1.5 z-10 grid size-11 place-items-center rounded-full text-ink-muted hover:bg-sunken hover:text-ink"><Icon icon={CloseIcon} size={20} /></Dialog.Close>
            {side}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <CommandPalette commands={commands} open={search} onOpenChange={setSearch} />
    </RoleContext.Provider>
  );
}

/** The head of a console page: its name, one line about it, and what can be done to the whole page. */
export function AdminHeader({ title, subtitle, actions }: { readonly title: ReactNode; readonly subtitle?: ReactNode; readonly actions?: ReactNode }) {
  return (
    <header className="mx-auto flex w-full max-w-[1440px] flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-6 pb-2 sm:pr-6 sm:pl-3">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] leading-9 font-medium tracking-[-0.02em] text-balance text-ink">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-[72ch] text-[15px] text-ink-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
