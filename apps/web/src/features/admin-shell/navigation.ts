// Console navigation (specs/09): what is happening, what needs a person, then money, switches and records. Each role sees
// only what it may open; the API decides again on every call.
import type { AdminMe } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import { AlertIcon, AuditIcon, CardIcon, FeesIcon, LiveIcon, LocationIcon, PasskeyIcon, PrivacyIcon, StoreIcon, SupportIcon, SwitchIcon, WaitlistIcon, type NavItem } from "@maple/ui";

type Role = AdminMe["role"];
interface Entry { readonly href: string; readonly key: MessageKey; readonly icon: NavItem["icon"]; readonly roles: readonly Role[] }
const EVERYONE: readonly Role[] = ["SUPPORT", "OPS", "FINANCE", "ADMIN"];

export const ADMIN_NAV: readonly Entry[] = [
  { href: "/admin/live", key: "tools.nav.live", icon: LiveIcon, roles: EVERYONE },
  { href: "/admin/exceptions", key: "admin.nav.exceptions", icon: AlertIcon, roles: EVERYONE },
  { href: "/admin/support", key: "tools.nav.support", icon: SupportIcon, roles: ["SUPPORT", "OPS", "ADMIN"] },
  { href: "/admin/stores", key: "admin.nav.stores", icon: StoreIcon, roles: ["OPS", "ADMIN"] },
  { href: "/admin/areas", key: "areas.title", icon: LocationIcon, roles: ["OPS", "ADMIN"] },
  { href: "/admin/waitlist", key: "waitlistConsole.title", icon: WaitlistIcon, roles: ["OPS", "ADMIN"] },
  { href: "/admin/switches", key: "admin.nav.switches", icon: SwitchIcon, roles: ["OPS", "ADMIN"] },
  { href: "/admin/fees", key: "tools.nav.fees", icon: FeesIcon, roles: ["FINANCE", "ADMIN"] },
  { href: "/admin/growth", key: "growthConsole.title", icon: CardIcon, roles: EVERYONE },
  { href: "/admin/privacy", key: "tools.nav.privacy", icon: PrivacyIcon, roles: ["ADMIN"] },
  { href: "/admin/audit", key: "tools.nav.audit", icon: AuditIcon, roles: ["ADMIN"] },
  { href: "/admin/access", key: "access.title", icon: PasskeyIcon, roles: EVERYONE },
];
/** Staff read times in one zone, whoever looks: the pilot city's. */
export const ADMIN_TIME_ZONE = "America/Toronto";
