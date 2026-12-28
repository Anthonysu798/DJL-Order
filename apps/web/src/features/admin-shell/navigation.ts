// Console navigation (specs/09): what is happening and what needs a person first, then the network, money, controls,
// records and your own account. Each role sees only what it may open; the API decides again on every call.
import type { AdminMe } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import { AlertIcon, AnalyticsIcon, AuditIcon, ChatIcon, CardIcon, FeesIcon, HomeIcon, LiveIcon, LocationIcon, PasskeyIcon, PrivacyIcon, StoreIcon, SupportIcon, SwitchIcon, TabletIcon, WaitlistIcon, type IconGlyph } from "@maple/ui";

export type Role = AdminMe["role"];
export interface NavEntry { readonly href: string; readonly key: MessageKey; readonly icon: IconGlyph; readonly roles: readonly Role[] }
export interface NavGroup { readonly id: "operate" | "network" | "money" | "control" | "records" | "account"; readonly entries: readonly NavEntry[] }
const EVERYONE: readonly Role[] = ["SUPPORT", "OPS", "FINANCE", "ADMIN"];

export const ADMIN_GROUPS: readonly NavGroup[] = [
  { id: "operate", entries: [
    { href: "/admin", key: "staffConsole.nav.overview", icon: HomeIcon, roles: EVERYONE },
    { href: "/admin/live", key: "tools.nav.live", icon: LiveIcon, roles: EVERYONE },
    { href: "/admin/exceptions", key: "admin.nav.exceptions", icon: AlertIcon, roles: EVERYONE },
    { href: "/admin/support", key: "tools.nav.support", icon: SupportIcon, roles: ["SUPPORT", "OPS", "ADMIN"] },
  ] },
  { id: "network", entries: [
    { href: "/admin/stores", key: "admin.nav.stores", icon: StoreIcon, roles: ["OPS", "ADMIN"] },
    { href: "/admin/areas", key: "areas.title", icon: LocationIcon, roles: ["OPS", "ADMIN"] },
    { href: "/admin/waitlist", key: "waitlistConsole.title", icon: WaitlistIcon, roles: ["OPS", "ADMIN"] },
  ] },
  { id: "money", entries: [
    { href: "/admin/finance", key: "books.title", icon: AnalyticsIcon, roles: ["FINANCE", "ADMIN"] },
    { href: "/admin/fees", key: "tools.nav.fees", icon: FeesIcon, roles: ["FINANCE", "ADMIN"] },
    { href: "/admin/growth", key: "staffConsole.nav.referrals", icon: CardIcon, roles: EVERYONE },
  ] },
  { id: "control", entries: [
    { href: "/admin/switches", key: "admin.nav.switches", icon: SwitchIcon, roles: ["OPS", "ADMIN"] },
    { href: "/admin/system", key: "staffConsole.nav.system", icon: AnalyticsIcon, roles: ["OPS", "ADMIN"] },
    { href: "/admin/assistant", key: "staffConsole.nav.assistant", icon: ChatIcon, roles: ["ADMIN"] },
  ] },
  { id: "records", entries: [
    { href: "/admin/privacy", key: "tools.nav.privacy", icon: PrivacyIcon, roles: ["ADMIN"] },
    { href: "/admin/audit", key: "tools.nav.audit", icon: AuditIcon, roles: ["ADMIN"] },
  ] },
  { id: "account", entries: [
    { href: "/admin/access", key: "access.title", icon: PasskeyIcon, roles: EVERYONE },
    { href: "/admin/sessions", key: "staffConsole.nav.sessions", icon: TabletIcon, roles: EVERYONE },
  ] },
];

/** The groups a role may see, without the ones left empty. */
export function groupsFor(role: Role): readonly NavGroup[] {
  return ADMIN_GROUPS.map((g) => ({ id: g.id, entries: g.entries.filter((e) => e.roles.includes(role)) })).filter((g) => g.entries.length > 0);
}

/** `/admin` is only itself; any other entry also covers the pages under it. */
export const isCurrent = (path: string, href: string): boolean => path === href || (href !== "/admin" && path.startsWith(`${href}/`));

/** Where a path sits in the list: its group and its entry, for the line at the top of the page. */
export function placeOf(path: string, groups: readonly NavGroup[]): { readonly group: NavGroup; readonly entry: NavEntry } | null {
  for (const group of groups) for (const entry of group.entries) if (isCurrent(path, entry.href)) return { group, entry };
  return null;
}

/** Staff read times in one zone, whoever looks: the pilot city's. */
export const ADMIN_TIME_ZONE = "America/Toronto";
