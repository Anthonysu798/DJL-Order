// Public surface of the staff notices module (09 §17): the console's inbox.
export { addStaffNotice, NOTICE_ROLES, type NewStaffNotice, type StaffNoticeRole } from "./addStaffNotice.ts";
export { listStaffNotices } from "./listStaffNotices.ts";
export { markStaffNoticesRead } from "./markStaffNoticesRead.ts";
export { STAFF_NOTICE_KEEP_MS, sweepStaffNotices } from "./sweepStaffNotices.ts";
export type { NoticeDeps, NoticeReader } from "./staffReader.ts";
