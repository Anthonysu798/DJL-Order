// Where a member of staff is signed in (specs/09 §1, SEC-013): their own sessions, and ending one or all the others.
// Never a colleague's: an id that is not the caller's answers 404, like one that does not exist.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

/** A store tablet (DEVICE) is not a person's session and never appears here; it is taken away in the restaurant's settings. */
export const StaffSessionKind = z.enum(["ADMIN", "MERCHANT", "CUSTOMER"]);
export const StaffSession = z.strictObject({
  /** The session row's id. The cookie's token is never sent back. */
  id: z.uuid(),
  /** The session this request came with. */
  current: z.boolean(),
  kind: StaffSessionKind,
  created_at: IsoInstant, last_seen_at: IsoInstant, expires_at: IsoInstant,
  /** The browser as it named itself when signing in: untrusted text, already stripped of control characters. Show as text only. */
  user_agent: z.string().max(300).nullable(),
  /** The address the sign-in came from (IPv4 or IPv6), or null when the edge did not vouch for one. */
  ip: z.string().max(45).nullable(),
});
export type StaffSession = z.infer<typeof StaffSession>;
/** Only sessions that still work: not ended, not expired and, for the console's own, not idle past 30 minutes. Newest first. */
export const StaffSessionList = z.strictObject({ sessions: z.array(StaffSession).max(200) });
export type StaffSessionList = z.infer<typeof StaffSessionList>;
export const StaffSessionsRevoked = z.strictObject({ revoked: z.number().int().min(0) });
export type StaffSessionsRevoked = z.infer<typeof StaffSessionsRevoked>;
/** When the session this request came with ends (09 §1). `now` is the server's clock, so a browser whose clock is off
 *  still counts down right. `idle_ends_at` moves with every request that is not marked as background; null for a
 *  session that has no idle limit. `ends_at` never moves for a console session: 8 hours after sign-in. */
export const StaffSessionEnds = z.strictObject({ now: IsoInstant, idle_ends_at: IsoInstant.nullable(), ends_at: IsoInstant });
export type StaffSessionEnds = z.infer<typeof StaffSessionEnds>;
