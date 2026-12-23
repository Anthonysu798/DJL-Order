// Merchant navigation (specs/08 §2). Order follows how often a kitchen uses each page.
import type { MessageKey } from "@maple/i18n";
import { FinanceIcon, KitchenIcon, MenuIcon, ClockIcon, SettingsIcon, TeamIcon, TodayIcon, type NavItem } from "@maple/ui";

export const MERCHANT_NAV = [
  { href: "/m", key: "shell.nav.today", icon: TodayIcon, primary: true },
  { href: "/m/orders", key: "shell.nav.orders", icon: KitchenIcon, primary: true },
  { href: "/m/menu", key: "shell.nav.menu", icon: MenuIcon, primary: true },
  { href: "/m/hours", key: "shell.nav.hours", icon: ClockIcon, primary: true },
  { href: "/m/finance", key: "shell.nav.finance", icon: FinanceIcon, primary: true },
] as const satisfies ReadonlyArray<{ href: string; key: MessageKey; icon: NavItem["icon"]; primary?: boolean }>;

export const MERCHANT_SECONDARY = [
  { href: "/m/team", key: "shell.nav.team", icon: TeamIcon },
  { href: "/m/settings", key: "shell.nav.settings", icon: SettingsIcon },
] as const satisfies ReadonlyArray<{ href: string; key: MessageKey; icon: NavItem["icon"] }>;
