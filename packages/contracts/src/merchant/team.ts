// Team management (specs/08 §2 permissions, §7 Team, §10 /v1/merchant/stores/{id}/members).
// Emails are never returned: members and invites carry a masked label only ("o•••@chatime.test").
import { z } from "zod";
import { IsoInstant, MemberRole, Uuid } from "../auth/index.ts";
import { TeamMember, type InviteRequest } from "./store.ts";

export const PendingInvite = z.strictObject({
  id: Uuid, email_masked: z.string(), role: MemberRole, store_ids: z.array(Uuid).nullable(),
  invited_at: IsoInstant, expires_at: IsoInstant,
});
export type PendingInvite = z.infer<typeof PendingInvite>;

export const TeamResponse = z.strictObject({
  merchant_id: Uuid,
  members: z.array(TeamMember),
  invites: z.array(PendingInvite),
});
export type TeamResponse = z.infer<typeof TeamResponse>;

/** Same answer whether or not the address already has a DJL Order account (no enumeration). */
export const InviteResponse = z.strictObject({ invite: PendingInvite });
export type InviteResponse = z.infer<typeof InviteResponse>;

export const ChangeRoleRequest = z.strictObject({ role: MemberRole, store_ids: z.array(Uuid).max(50).nullable() });
export type ChangeRoleRequest = z.infer<typeof ChangeRoleRequest>;

export type TeamMemberWire = z.infer<typeof TeamMember>;
export type InviteInput = z.infer<typeof InviteRequest>;
