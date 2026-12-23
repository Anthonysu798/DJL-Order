// Public surface of the team module: members, invites, roles (specs/08 §2, §7 Team).
export { listTeam } from "./listTeam.ts";
export { inviteMember, INVITE_TTL_MS, MAX_OPEN_INVITES } from "./inviteMember.ts";
export { removeMember } from "./removeMember.ts";
export { changeMemberRole } from "./changeMemberRole.ts";
export { revokeInvite } from "./revokeInvite.ts";
export { maskEmail } from "./teamRows.ts";
export type { TeamDeps } from "./teamScope.ts";
