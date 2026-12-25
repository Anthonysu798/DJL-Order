// The bell's list as the page holds it (09 §17): the newest notices from the server, older pages the person asked for
// under them, and what they marked read a moment ago. Pure functions; useInbox.ts does the reading and writing.
import type { StaffNotice, StaffNoticePage } from "@maple/contracts";

export type View = "ALL" | "UNREAD";
export type Inbox = { readonly [K in keyof StaffNoticePage]: Readonly<StaffNoticePage[K]> };
export const EMPTY: Inbox = { notices: [], unread: 0, next: null };
/** The server stops counting here (contracts/admin/notices.ts); the bell says "99+". */
export const MANY = 100;

/** A 200 that is not our answer (a maintenance page, an empty body) counts as a read that failed. The bell sits in the
 *  frame of every page, so what it holds has to be a list. */
export function pageOf(answer: unknown): StaffNoticePage {
  const a = answer as Partial<StaffNoticePage> | null | undefined;
  if (!a || !Array.isArray(a.notices) || typeof a.unread !== "number") throw new Error("not a page of notices");
  return { notices: a.notices, unread: a.unread, next: a.next ?? null };
}

export const inboxPath = (view: View, before?: string | null): `/v1/admin/${string}` => `/v1/admin/notices?view=${view}${before ? `&before=${before}` : ""}`;

/** The page a notice leads to. Each role only gets notices whose page it may open. */
export function hrefOf(n: StaffNotice): string {
  switch (n.kind) {
    case "EXCEPTION_OPENED": return n.order_id ? `/admin/orders/${n.order_id}` : "/admin/exceptions";
    case "CASE_OPENED": case "CASE_REPLIED": return n.target_id ? `/admin/support/${n.target_id}` : "/admin/support";
    case "STORE_SUBMITTED": return n.target_id ? `/admin/stores/${n.target_id}` : "/admin/stores";
    case "SWITCH_ON": case "SWITCH_OFF": return "/admin/switches";
    case "FEE_PROPOSED": return "/admin/fees";
    default: return "/admin/access";
  }
}

const readHere = (n: StaffNotice, read: ReadonlySet<string>): StaffNotice => (!n.read && read.has(n.id) ? { ...n, read: true } : n);

/** A fresh first page goes on top. Older pages already on screen stay under it when the two join up; when more than a
 *  page arrived in between they would leave a hole, so the list starts again from the fresh page. `read`: marked on
 *  this page a moment ago; an answer that was already on its way must not bring the dot back. */
export function withFresh(shown: Inbox, fresh: Inbox, read: ReadonlySet<string>): Inbox {
  const top = fresh.notices.map((n) => readHere(n, read));
  const ids = new Set(top.map((n) => n.id));
  const joins = shown.notices.some((n) => ids.has(n.id));
  const older = joins && fresh.next ? shown.notices.filter((n) => !ids.has(n.id) && n.created_at <= (top.at(-1)?.created_at ?? "")) : [];
  return older.length ? { notices: [...top, ...older], unread: fresh.unread, next: shown.next } : { notices: top, unread: fresh.unread, next: fresh.next };
}

/** The page after `cursor`, added under the list. An answer to a question the list has moved on from is dropped. */
export function withOlder(shown: Inbox, cursor: string, page: Inbox, read: ReadonlySet<string>): Inbox {
  if (shown.next !== cursor) return shown;
  const ids = new Set(shown.notices.map((n) => n.id));
  return { notices: [...shown.notices, ...page.notices.filter((n) => !ids.has(n.id)).map((n) => readHere(n, read))], unread: shown.unread, next: page.next };
}

/** The list right after the person marked some notices read (`null`: all of them), before the server has answered. */
export function withRead(shown: Inbox, ids: readonly string[] | null): Inbox {
  const hit = ids ? new Set(ids) : null;
  let marked = 0;
  const notices = shown.notices.map((n) => {
    if (n.read || (hit && !hit.has(n.id))) return n;
    marked += 1;
    return { ...n, read: true };
  });
  return { notices, unread: hit ? Math.max(0, shown.unread - marked) : 0, next: shown.next };
}
