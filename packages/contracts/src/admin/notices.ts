// The console's bell (specs/09 §17): a stored inbox of things that happened, addressed to staff roles or to one person.
// A notice carries ids and kinds only. The store's name and the order's code beside it are looked up when the list is
// read; no customer's name or words appear here. A notice that is not the caller's answers 404, like one that does not exist.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { ExceptionType } from "./exceptions.ts";
import { SupportCategory } from "./support.ts";

export const STAFF_NOTICE_KINDS = [
  "STORE_SUBMITTED", "EXCEPTION_OPENED", "CASE_OPENED", "CASE_REPLIED", "SWITCH_ON", "SWITCH_OFF",
  "STAFF_GRANTED", "STAFF_ROLE_CHANGED", "STAFF_REVOKED", "ROLE_YOURS", "FEE_PROPOSED",
] as const;
export const StaffNoticeKind = z.enum(STAFF_NOTICE_KINDS);
export type StaffNoticeKind = z.infer<typeof StaffNoticeKind>;

/** Where a page starts: the time and id of the last notice of the page before, as `next` gave it. */
const Cursor = z.string().regex(/^\d{1,15}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

export const StaffNoticeQuery = z.strictObject({
  view: z.enum(["ALL", "UNREAD"]).default("ALL"),
  before: Cursor.optional(),
});
export type StaffNoticeQuery = z.infer<typeof StaffNoticeQuery>;

export const StaffNotice = z.strictObject({
  id: Uuid, kind: StaffNoticeKind, created_at: IsoInstant,
  /** By the caller. What the caller did themselves is never unread. */
  read: z.boolean(),
  /** The store, exception, support case or fee proposal it is about; for a change of staff, that member of staff. */
  target_id: Uuid.nullable(),
  /** One of our own names: the switch's key, or the role that was given. */
  target_key: z.string().max(60).nullable(),
  /** Looked up for this answer, null when the thing is gone or has none. */
  order_id: Uuid.nullable(), short_code: z.string().max(12).nullable(), store_name: z.string().max(120).nullable(),
  exception_type: ExceptionType.nullable(), case_category: SupportCategory.nullable(),
  /** A P0 problem or an urgent case. */
  urgent: z.boolean(),
});
export type StaffNotice = z.infer<typeof StaffNotice>;

/** Newest first, 30 at a time. `unread` counts everything unread, whatever the view; 100 means "100 or more". */
export const StaffNoticePage = z.strictObject({
  notices: z.array(StaffNotice).max(30),
  unread: z.number().int().min(0).max(100),
  next: Cursor.nullable(),
});
export type StaffNoticePage = z.infer<typeof StaffNoticePage>;

/** Some notices by id, or everything up to and including an instant: the newest one the person has on screen, so
 *  a notice that arrived since is not marked unseen. */
export const StaffNoticeRead = z.union([
  z.strictObject({ ids: z.array(Uuid).min(1).max(100) }),
  z.strictObject({ all: z.literal(true), until: IsoInstant }),
]);
export type StaffNoticeRead = z.infer<typeof StaffNoticeRead>;

export const StaffNoticesMarked = z.strictObject({ marked: z.number().int().min(0), unread: z.number().int().min(0).max(100) });
export type StaffNoticesMarked = z.infer<typeof StaffNoticesMarked>;
