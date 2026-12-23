// Console frame: the same shell as the restaurant dashboard, with its own navigation and the signed-in role.
"use client";
import type { AdminMe } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AppShell, Banner, Brand, TopBar } from "@maple/ui";
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { NextLink, PreferencesMenu, useOnline } from "../merchant-shell/index.ts";
import { ADMIN_NAV } from "./navigation.ts";

const Role = createContext<AdminMe["role"]>("SUPPORT");
/** What the person may do. The API checks every action again; this only hides buttons that would be refused. */
export const useAdminRole = () => useContext(Role);

export function AdminShell({ role, badges, children }: { readonly role: AdminMe["role"]; readonly badges: Readonly<Record<string, number>>; readonly children: ReactNode }) {
  const t = useT();
  const online = useOnline();
  const nav = ADMIN_NAV.filter((n) => n.roles.includes(role)).map((n) => ({ href: n.href, label: t(n.key), icon: n.icon, primary: true, badge: badges[n.href] || undefined }));
  return (
    <Role.Provider value={role}>
      <AppShell nav={nav} current={usePathname()} Link={NextLink} brand={<Brand />} banner={online ? null : <Banner tone="offline" className="rounded-none">{t("common.states.offline")}</Banner>}>
        {children}
      </AppShell>
    </Role.Provider>
  );
}

export function AdminHeader({ title, subtitle, theme }: { readonly title: ReactNode; readonly subtitle?: ReactNode; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const role = useAdminRole();
  return (
    <TopBar title={title} subtitle={subtitle} scope={<span className="font-display text-[17px] font-medium text-ink">{t("admin.title")}</span>}
      status={<span className="hidden text-sm text-ink-subtle sm:inline">{t("admin.account", { role: t(`admin.role.${role}`) })}</span>} actions={<PreferencesMenu theme={theme} />} actionsBeside />
  );
}
